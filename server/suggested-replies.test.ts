import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

process.env.APP_SESSION_SECRET = "test-session-secret-that-is-at-least-64-characters-long-for-tests-123456";

vi.mock("./db", async importOriginal => ({
  ...(await importOriginal<typeof import("./db")>()),
  recordAiUsage: vi.fn(async () => undefined),
  getCheckInById: vi.fn(),
  getClientRow: vi.fn(),
  aiCallsToday: vi.fn(async () => 0),
  addCoachAiRequest: vi.fn(async () => 1),
}));

const db = await import("./db");
const { draftCheckInReply, finishReply, FIRST_NAME_PLACEHOLDER } = await import("./ai");
const { appRouter } = await import("./routers");
const { SUMMARY_PENDING_REASON } = await import("@shared/coach");

const realFetch = globalThis.fetch;
const modelSays = (reply: string) =>
  vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ reply }) } }] }), { status: 200 }));
const promptOf = (fetchMock: ReturnType<typeof vi.fn>) =>
  (JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string).messages as { content: string }[]).map(m => m.content).join("\n");

const answers = { energy: 2, sessionsCompleted: 2, sleep: 3, pain: "Left knee aches after squats", helpRequest: "Knee-friendly leg day" };
const coach = { id: 3, email: "c@example.com", name: "Thandi Nkosi", isAdmin: false } as never;
const caller = () => appRouter.createCaller({ req: { ip: "198.51.100.7", headers: {}, socket: {} } as never, res: {} as never, coach });

beforeEach(() => {
  process.env.GEMINI_API_KEY = "test-key-not-real";
  vi.mocked(db.getCheckInById).mockReset().mockResolvedValue({ id: 5, clientId: 9, answers, flagReason: "Pain or niggle reported", summaryPending: false } as never);
  vi.mocked(db.getClientRow).mockReset().mockResolvedValue({ id: 9, coachId: 3, name: "Sipho Dlamini", goal: "Build strength", daysPerWeek: 4 } as never);
  vi.mocked(db.addCoachAiRequest).mockReset().mockResolvedValue(1);
});
afterEach(() => {
  globalThis.fetch = realFetch;
  delete process.env.GEMINI_API_KEY;
});

describe("finishReply", () => {
  it("puts the first name where the model left the placeholder, in any of its usual spellings", () => {
    expect(finishReply(`Hey ${FIRST_NAME_PLACEHOLDER}, great week!`, "Sipho")).toBe("Hey Sipho, great week!");
    expect(finishReply("Hi {first_name} and [Name]", "Sipho")).toBe("Hi Sipho and Sipho");
  });
  it("turns markdown and wrapping quotes into plain WhatsApp text", () => {
    expect(finishReply('"Nice work on **all four** sessions."', "Sam")).toBe("Nice work on all four sessions.");
  });
  it("caps the length", () => expect(finishReply("a".repeat(2000), "Sam").length).toBe(700));
});

describe("drafting a reply", () => {
  it("never sends the client's name or initials to the AI, and fences off what the client wrote", async () => {
    const fetchMock = modelSays(`Hey ${FIRST_NAME_PLACEHOLDER}, sorry about the knee.`);
    globalThis.fetch = fetchMock as never;
    const reply = await draftCheckInReply({ clientFirstName: "Sipho", goal: "Build strength", sessionsPlanned: 4, answers, flagReason: "", tone: "friendly" });
    expect(reply).toBe("Hey Sipho, sorry about the knee.");
    const prompt = promptOf(fetchMock);
    expect(prompt).not.toMatch(/Sipho|Dlamini|S\.D\./);
    expect(prompt).toContain("<CHECKIN_TEXT>");
    expect(prompt).toContain("Left knee aches after squats");
    expect(prompt).toMatch(/Never diagnose/);
  });

  it("asks for the tone the coach picked", async () => {
    const fetchMock = modelSays("Short and sweet.");
    globalThis.fetch = fetchMock as never;
    await draftCheckInReply({ clientFirstName: "Sipho", goal: "G", sessionsPlanned: 3, answers, flagReason: "", tone: "short" });
    expect(promptOf(fetchMock)).toMatch(/under 30 words/);
  });
});

describe("checkIns.suggestReply", () => {
  it("returns a reply for the coach's own check-in and counts it in the daily AI allowance", async () => {
    globalThis.fetch = modelSays(`${FIRST_NAME_PLACEHOLDER}, let's swap squats for box squats this week.`) as never;
    await expect(caller().checkIns.suggestReply({ checkInId: 5, tone: "direct" })).resolves.toEqual({
      reply: "Sipho, let's swap squats for box squats this week.",
    });
    expect(db.getCheckInById).toHaveBeenCalledWith(3, 5);
    expect(db.addCoachAiRequest).toHaveBeenCalledWith(3, "summary");
  });

  it("refuses another coach's check-in without calling the AI", async () => {
    vi.mocked(db.getCheckInById).mockResolvedValue(null);
    const fetchMock = modelSays("x");
    globalThis.fetch = fetchMock as never;
    await expect(caller().checkIns.suggestReply({ checkInId: 99 })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(db.addCoachAiRequest).not.toHaveBeenCalled();
  });

  it("stops at the daily allowance with a plain message", async () => {
    vi.mocked(db.addCoachAiRequest).mockResolvedValue(61);
    await expect(caller().checkIns.suggestReply({ checkInId: 5 })).rejects.toThrow(/summaries and suggested replies/);
  });

  it("says try again in a minute when the AI is down", async () => {
    globalThis.fetch = vi.fn(async () => new Response("oops", { status: 503 })) as never;
    await expect(caller().checkIns.suggestReply({ checkInId: 5 })).rejects.toMatchObject({ code: "BAD_GATEWAY", message: expect.stringMatching(/try again in a minute/) });
  });

  it("doesn't pass the 'summary pending' placeholder to the AI as a reason", async () => {
    vi.mocked(db.getCheckInById).mockResolvedValue({ id: 5, clientId: 9, answers, flagReason: SUMMARY_PENDING_REASON } as never);
    const fetchMock = modelSays("Fine.");
    globalThis.fetch = fetchMock as never;
    await caller().checkIns.suggestReply({ checkInId: 5 });
    expect(promptOf(fetchMock)).not.toContain(SUMMARY_PENDING_REASON);
  });
});
