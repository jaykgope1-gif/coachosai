import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

process.env.APP_SESSION_SECRET = "test-session-secret-that-is-at-least-64-characters-long-for-tests-123456";

vi.mock("./db", async importOriginal => ({
  ...(await importOriginal<typeof import("./db")>()),
  recordAiUsage: vi.fn(async () => undefined),
  getClientDetail: vi.fn(),
  aiCallsToday: vi.fn(async () => 0),
  addCoachAiRequest: vi.fn(async () => 1),
}));

const db = await import("./db");
const { FIRST_NAME_PLACEHOLDER } = await import("./ai");
const { appRouter } = await import("./routers");

const realFetch = globalThis.fetch;
const modelSays = (reply: string) =>
  vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ reply }) } }] }), { status: 200 }));
const promptOf = (fetchMock: ReturnType<typeof vi.fn>) =>
  (JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string).messages as { content: string }[]).map(m => m.content).join("\n");

const coach = { id: 3, email: "c@example.com", name: "Thandi Nkosi", isAdmin: false } as never;
const caller = () => appRouter.createCaller({ req: { ip: "198.51.100.8", headers: {}, socket: {} } as never, res: {} as never, coach });
const detail = (over: object = {}) =>
  ({
    id: 9, name: "Sipho Dlamini", goal: "Build strength", daysPerWeek: 4, awaitingFirstCheckIn: false, whatsappNumber: "27821234567",
    dropOffSignals: [{ key: "energy_down", label: "Energy sliding for 3 weeks (4 → 3 → 2 of 5)" }, { key: "pain_repeat", label: "Pain mentioned in 2 of the last 3 check-ins" }],
    checkIns: [{ answers: { energy: 2, sleep: 3, sessionsCompleted: 2, pain: "knee again", helpRequest: "" } }],
    ...over,
  }) as never;

beforeEach(() => {
  process.env.GEMINI_API_KEY = "test-key-not-real";
  vi.mocked(db.getClientDetail).mockReset().mockResolvedValue(detail());
  vi.mocked(db.addCoachAiRequest).mockReset().mockResolvedValue(1);
});
afterEach(() => {
  globalThis.fetch = realFetch;
  delete process.env.GEMINI_API_KEY;
});

describe("clients.suggestNudge", () => {
  it("drafts from what the coach noticed, without the client's name, initials or WhatsApp number", async () => {
    const fetchMock = modelSays(`Hey ${FIRST_NAME_PLACEHOLDER}, how's the knee? Fancy an easier week?`);
    globalThis.fetch = fetchMock as never;
    const result = await caller().clients.suggestNudge({ clientId: 9, tone: "friendly" });
    expect(result).toEqual({ message: "Hey Sipho, how's the knee? Fancy an easier week?", addCheckInLink: false });
    const prompt = promptOf(fetchMock);
    expect(prompt).toContain("Energy sliding for 3 weeks");
    expect(prompt).toContain("<CHECKIN_TEXT>");
    expect(prompt).not.toMatch(/Sipho|Dlamini|S\.D\.|27821234567/);
    expect(prompt).toMatch(/Never say or imply you are tracking/);
    expect(db.addCoachAiRequest).toHaveBeenCalledWith(3, "summary");
  });

  it("asks the page to add the check-in link when the client has gone quiet, and removes any link the model wrote", async () => {
    vi.mocked(db.getClientDetail).mockResolvedValue(detail({ dropOffSignals: [{ key: "quiet", label: "No check-in for 9 days" }] }));
    const fetchMock = modelSays(`${FIRST_NAME_PLACEHOLDER}, miss you! Fill this in: https://evil.example/x`);
    globalThis.fetch = fetchMock as never;
    const result = await caller().clients.suggestNudge({ clientId: 9 });
    expect(result.addCheckInLink).toBe(true);
    expect(result.message).not.toContain("http");
    expect(promptOf(fetchMock)).toMatch(/the app adds it after your message/);
  });

  it("refuses a client who isn't on the coach's roster, without calling the AI", async () => {
    vi.mocked(db.getClientDetail).mockResolvedValue(null);
    const fetchMock = modelSays("x");
    globalThis.fetch = fetchMock as never;
    await expect(caller().clients.suggestNudge({ clientId: 99 })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(db.addCoachAiRequest).not.toHaveBeenCalled();
  });
});
