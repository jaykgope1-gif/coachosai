import { beforeEach, describe, expect, it, vi } from "vitest";

process.env.APP_SESSION_SECRET = "test-session-secret-that-is-at-least-64-characters-long-for-tests-123456";

vi.mock("./db", async importOriginal => ({
  ...(await importOriginal<typeof import("./db")>()),
  getAttentionRoster: vi.fn(),
  listAttentionActions: vi.fn(),
  recordAttentionAction: vi.fn(),
  deleteAttentionAction: vi.fn(),
  markClientCheckInsRead: vi.fn(),
  listAttentionHistory: vi.fn(),
}));

const db = await import("./db");
const { appRouter } = await import("./routers");

const coach = { id: 7, email: "c@example.com", name: "Coach", isAdmin: false, isDemo: false, sessionsValidAfter: null, passwordHash: "x" };
const caller = () =>
  appRouter.createCaller({ req: { headers: {}, ip: "203.0.113.9", socket: {} } as never, res: {} as never, coach: coach as never });

const sam = {
  id: 11,
  name: "Sam Taylor",
  isSample: false,
  checkInToken: "tok-sam",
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
