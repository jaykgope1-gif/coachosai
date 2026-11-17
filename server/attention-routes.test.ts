import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

process.env.APP_SESSION_SECRET = "test-session-secret-that-is-at-least-64-characters-long-for-tests-123456";

vi.mock("./db", async importOriginal => ({
  ...(await importOriginal<typeof import("./db")>()),
  getCheckInQuestions: vi.fn(async () => ({ questions: (await import("@shared/checkInForm")).DEFAULT_QUESTIONS, isDefault: true })),
  getAttentionRoster: vi.fn(),
  listAttentionActions: vi.fn(),
  recordAttentionAction: vi.fn(),
  deleteAttentionAction: vi.fn(),
  markClientCheckInsRead: vi.fn(),
  listAttentionHistory: vi.fn(),
  getClientRow: vi.fn(),
  aiCallsToday: vi.fn(async () => 0),
  addCoachAiRequest: vi.fn(async () => 1),
  recordAiUsage: vi.fn(async () => undefined),
}));

const db = await import("./db");
const realFetch = globalThis.fetch;
/** Fakes one Gemini reply and records what was sent. */
function fakeGemini(reply: object) {
  const fetchMock = vi.fn(async (_url: string, _init: RequestInit) =>
    new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(reply) } }], usage: { prompt_tokens: 100, completion_tokens: 50 } }), { status: 200 })
  );
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  return fetchMock;
}
const { appRouter } = await import("./routers");

const coach = { id: 7, email: "c@example.com", name: "Coach", isAdmin: false, isDemo: false, sessionsValidAfter: null, passwordHash: "x" };
const caller = () =>
  appRouter.createCaller({ req: { headers: {}, ip: "203.0.113.9", socket: {} } as never, res: {} as never, coach: coach as never });

const sam = {
  id: 11,
  name: "Sam Taylor",
  isSample: false,
  checkInToken: "tok-sam",
  phone: null,
  assignedProgram: null,
  recentLifts: [],
  recentSessions: [],
  daysPerWeek: 4,
  addedAt: new Date(Date.now() - 60 * 86_400_000),
  missedCheckIns: 0,
  checkIns: [
    {
      id: 501,
      submittedAt: new Date(Date.now() - 86_400_000),
      answers: { energy: 4, sessionsCompleted: 1, sleep: 4, pain: "Left knee", helpRequest: "" },
      flag: "attention" as const,
      flagReason: "Pain or niggle reported",
      isRead: false,
    },
  ],
  assignedProgramUpdatedAt: new Date(),
  lastLoggedOn: null,
};

describe("This week routes", () => {
  beforeEach(() => {
    vi.mocked(db.getAttentionRoster).mockReset().mockImplementation(async (_coachId, only) => (only === undefined || only === sam.id ? [sam] : []));
    vi.mocked(db.listAttentionActions).mockReset().mockResolvedValue([]);
    vi.mocked(db.recordAttentionAction).mockReset().mockResolvedValue(900);
    vi.mocked(db.deleteAttentionAction).mockReset().mockResolvedValue(true);
    vi.mocked(db.markClientCheckInsRead).mockReset().mockResolvedValue(undefined);
  });

  it("returns this week's queue for the signed-in coach only", async () => {
    const queue = await caller().attention.week();
    expect(db.getAttentionRoster).toHaveBeenCalledWith(7);
    expect(db.listAttentionActions).toHaveBeenCalledWith(7, queue.weekStart);
    expect(queue.open).toHaveLength(1);
    expect(queue.open[0]).toMatchObject({ clientId: 11, tier: "urgent" });
  });

  it("records 'done' with the signals the coach saw and marks the check-ins they saw as read", async () => {
    const result = await caller().attention.resolve({ clientId: 11, outcome: "done", note: "  Called her  ", seenCheckInId: 501 });
    expect(result).toEqual({ id: 900 });
    expect(db.recordAttentionAction).toHaveBeenCalledWith(7, {
      clientId: 11,
      weekStart: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      outcome: "done",
      note: "Called her",
      signals: ["Reported pain or a niggle", "Missed sessions", "Check-in not read yet"],
    });
    expect(db.markClientCheckInsRead).toHaveBeenCalledWith(7, 11, 501);
  });

  it("'not needed' keeps the reason as the note and marks the check-ins seen", async () => {
    await caller().attention.resolve({ clientId: 11, outcome: "dismissed", note: "Client is on a planned break", seenCheckInId: 501 });
    expect(db.recordAttentionAction).toHaveBeenCalledWith(7, expect.objectContaining({ outcome: "dismissed", note: "Client is on a planned break" }));
    expect(db.markClientCheckInsRead).toHaveBeenCalledWith(7, 11, 501);
  });

  it("'next week' leaves check-ins unread", async () => {
    await caller().attention.resolve({ clientId: 11, outcome: "snoozed", seenCheckInId: 501 });
    expect(db.recordAttentionAction).toHaveBeenCalledWith(7, expect.objectContaining({ outcome: "snoozed", note: null }));
    expect(db.markClientCheckInsRead).not.toHaveBeenCalled();
  });

  it("refuses when a newer check-in arrived than the one the coach was looking at", async () => {
    await expect(caller().attention.resolve({ clientId: 11, outcome: "done", seenCheckInId: 499 })).rejects.toMatchObject({
      code: "CONFLICT",
      message: "A new check-in from Sam just arrived. Have a look before marking them handled.",
    });
    await expect(caller().attention.resolve({ clientId: 11, outcome: "done", seenCheckInId: null })).rejects.toMatchObject({ code: "CONFLICT" });
    expect(db.recordAttentionAction).not.toHaveBeenCalled();
  });

  it("refuses another coach's client and an action that is already undone", async () => {
    await expect(caller().attention.resolve({ clientId: 12, outcome: "done", seenCheckInId: null })).rejects.toMatchObject({ code: "NOT_FOUND" });
    vi.mocked(db.deleteAttentionAction).mockResolvedValue(false);
    await expect(caller().attention.undo({ actionId: 900 })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(db.deleteAttentionAction).toHaveBeenCalledWith(7, 900);
  });

  it("caps the note length and requires a known outcome", async () => {
    await expect(caller().attention.resolve({ clientId: 11, outcome: "done", note: "x".repeat(501), seenCheckInId: 501 })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(caller().attention.resolve({ clientId: 11, outcome: "ignored" as never, seenCheckInId: 501 })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("needs a signed-in coach", async () => {
    const anonymous = appRouter.createCaller({ req: { headers: {}, socket: {} } as never, res: {} as never, coach: null });
    await expect(anonymous.attention.week()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});

describe("AI message drafts in This week", () => {
  beforeEach(() => {
    vi.mocked(db.getAttentionRoster).mockReset().mockImplementation(async (_coachId, only) => (only === sam.id ? [sam] : []));
    vi.mocked(db.getClientRow).mockReset().mockImplementation(async (_coachId, id) => (id === sam.id ? ({ id: sam.id, name: sam.name, goal: "Run a half marathon", daysPerWeek: 4 } as never) : undefined));
    vi.mocked(db.addCoachAiRequest).mockReset().mockResolvedValue(1);
    process.env.GEMINI_API_KEY = "test-key-not-real";
  });
  afterEach(() => {
    globalThis.fetch = realFetch;
    delete process.env.GEMINI_API_KEY;
  });

  it("sends only initials and the signals, and fills in the first name afterwards", async () => {
    const fetchMock = fakeGemini({ nextStep: "Ask about the knee and lighten lower-body work", message: "Hi {firstName}, sorry to hear about the left knee. How is it today?" });
    const draft = await caller().attention.aiDraft({ clientId: 11 });
    expect(draft).toEqual({ nextStep: "Ask about the knee and lighten lower-body work", message: "Hi Sam, sorry to hear about the left knee. How is it today?" });
    const sent = String(fetchMock.mock.calls[0][1].body);
    expect(sent).toContain("call the client {firstName}): S.T.");
    expect(sent).toContain("Reported pain or a niggle");
    // Admin reasons are marked so they stay out of the client's message.
    expect(sent).toContain("[coach-only] Check-in not read yet");
    expect(sent).not.toContain("[coach-only] Reported pain");
    expect(sent).not.toMatch(/Sam|Taylor/);
    expect(db.addCoachAiRequest).toHaveBeenCalledWith(7, "message");
    expect(db.recordAiUsage).toHaveBeenCalledWith(expect.objectContaining({ kind: "message", ok: true }));
  });

  it("never lets the client's initials through as their name", async () => {
    fakeGemini({ nextStep: "Check on S.T.'s knee", message: "Hi S.T., you mentioned your left knee. How is it today?" });
    const draft = await caller().attention.aiDraft({ clientId: 11 });
    expect(draft).toEqual({ nextStep: "Check on Sam's knee", message: "Hi Sam, you mentioned your left knee. How is it today?" });
  });

  it("fixes the greeting, and leaves ordinary words alone for one-letter initials", async () => {
    const { withFirstNamePlaceholder } = await import("./ai");
    expect(withFirstNamePlaceholder("Hi there, how was the week?", "S.T.")).toBe("Hi {firstName}, how was the week?");
    expect(withFirstNamePlaceholder("Hey T. E.! Nice work.", "T.E.")).toBe("Hey {firstName}! Nice work.");
    expect(withFirstNamePlaceholder("Hi A., A quick note: TEN reps is fine.", "A.")).toBe("Hi {firstName}, A quick note: TEN reps is fine.");
  });

  it("adds the client's link placeholder if the model leaves it out", async () => {
    const quiet = { ...sam, checkIns: [{ ...sam.checkIns[0], submittedAt: new Date(Date.now() - 20 * 86_400_000), isRead: true }] };
    vi.mocked(db.getAttentionRoster).mockResolvedValue([quiet]);
    fakeGemini({ nextStep: "Reach out", message: "Hi {firstName}, how are things?" });
    const draft = await caller().attention.aiDraft({ clientId: 11 });
    expect(draft.message).toBe("Hi Sam, how are things? {checkInLink}");
  });

  it("says AI is off without using the allowance when there's no key", async () => {
    delete process.env.GEMINI_API_KEY;
    globalThis.fetch = vi.fn() as never;
    await expect(caller().attention.aiDraft({ clientId: 11 })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    expect(db.addCoachAiRequest).not.toHaveBeenCalled();
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it("gives a friendly error when the model fails, and refuses other coaches' clients", async () => {
    globalThis.fetch = vi.fn(async () => new Response(JSON.stringify({ error: { message: "quota" } }), { status: 429 })) as never;
    await expect(caller().attention.aiDraft({ clientId: 11 })).rejects.toMatchObject({ code: "BAD_GATEWAY", message: expect.stringMatching(/suggested message below still works/) });
    await expect(caller().attention.aiDraft({ clientId: 12 })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("stops at the daily allowance", async () => {
    vi.mocked(db.addCoachAiRequest).mockResolvedValue(41);
    await expect(caller().attention.aiDraft({ clientId: 11 })).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS", message: expect.stringMatching(/40 AI message drafts/) });
  });
});
