import { beforeEach, describe, expect, it, vi } from "vitest";
import { SUMMARY_PENDING_REASON, isSummaryPending } from "@shared/coach";

process.env.APP_SESSION_SECRET = "test-session-secret-that-is-at-least-64-characters-long-for-tests-123456";

vi.mock("./db", async importOriginal => ({
  ...(await importOriginal<typeof import("./db")>()),
  getClientByToken: vi.fn(),
  createCheckIn: vi.fn(),
  updateCheckInSummary: vi.fn(),
  aiCallsToday: vi.fn(),
  addCoachAiRequest: vi.fn(),
}));

vi.mock("./ai", async importOriginal => ({
  ...(await importOriginal<typeof import("./ai")>()),
  summarizeCheckIn: vi.fn(),
}));

const db = await import("./db");
const ai = await import("./ai");
const { appRouter } = await import("./routers");
const { resetLimitsForTests } = await import("./limits");

const client = { id: 5, coachId: 1, name: "Sam Example", goal: "Get stronger", daysPerWeek: 4 };
const answers = { energy: 2, sessionsCompleted: 1, sleep: 2, pain: "Sore knee", helpRequest: "" };

function publicCaller() {
  return appRouter.createCaller({
    req: { ip: "203.0.113.1", headers: {}, socket: {} } as never,
    res: {} as never,
    coach: null,
  });
}

describe("public check-in submission", () => {
  beforeEach(() => {
    resetLimitsForTests();
    vi.mocked(db.getClientByToken).mockResolvedValue(client as never);
    vi.mocked(db.createCheckIn).mockReset().mockResolvedValue(42);
    vi.mocked(db.updateCheckInSummary).mockReset().mockResolvedValue(undefined);
    vi.mocked(ai.summarizeCheckIn).mockReset();
    vi.mocked(db.aiCallsToday).mockReset().mockResolvedValue(0);
    vi.mocked(db.addCoachAiRequest).mockReset().mockResolvedValue(1);
  });

  it("counts the summary towards the client's coach, and keeps it pending once that coach's allowance is used", async () => {
    vi.mocked(db.addCoachAiRequest).mockResolvedValue(61);

    const result = await publicCaller().checkIns.submit({ token: "token-abcdefgh", consent: true, answers });

    expect(db.addCoachAiRequest).toHaveBeenCalledWith(1, "summary");
    expect(result).toEqual({ saved: true, summaryPending: true });
    expect(ai.summarizeCheckIn).not.toHaveBeenCalled();
  });

  it("allows 5 submissions per link per hour whatever address they come from", async () => {
    vi.mocked(ai.summarizeCheckIn).mockResolvedValue({ summary: "ok", flag: "ok", flagReason: "" });
    for (let i = 0; i < 5; i++) {
      const caller = appRouter.createCaller({ req: { ip: `198.51.100.${i}`, headers: {}, socket: {} } as never, res: {} as never, coach: null });
      await caller.checkIns.submit({ token: "token-abcdefgh", consent: true, answers });
    }
    const fresh = appRouter.createCaller({ req: { ip: "198.51.100.99", headers: {}, socket: {} } as never, res: {} as never, coach: null });
    await expect(fresh.checkIns.submit({ token: "token-abcdefgh", consent: true, answers })).rejects.toThrow(/reached the limit/);
  });

  it("saves the answers as 'summary pending' when the AI is down, and never loses them", async () => {
    vi.mocked(ai.summarizeCheckIn).mockRejectedValue(new ai.AiUnavailableError("model down"));

    const result = await publicCaller().checkIns.submit({ token: "token-abcdefgh", consent: true, answers });

    expect(result).toEqual({ saved: true, summaryPending: true });
    expect(db.createCheckIn).toHaveBeenCalledWith(
      expect.objectContaining({ clientId: 5, answers, summary: "", flag: "attention", flagReason: SUMMARY_PENDING_REASON })
    );
    expect(db.updateCheckInSummary).not.toHaveBeenCalled();
  });

  it("saves first, then fills in the summary when the AI works", async () => {
    vi.mocked(ai.summarizeCheckIn).mockResolvedValue({ summary: "1 of 4 sessions. Sore knee.", flag: "attention", flagReason: "Knee pain" });

    const result = await publicCaller().checkIns.submit({ token: "token-abcdefgh", consent: true, answers });

    expect(result).toEqual({ saved: true, summaryPending: false });
    expect(db.createCheckIn).toHaveBeenCalledTimes(1);
    expect(db.updateCheckInSummary).toHaveBeenCalledWith(42, "1 of 4 sessions. Sore knee.", "attention", "Knee pain");
  });

  it("treats an empty stored summary as pending", () => {
    expect(isSummaryPending("")).toBe(true);
    expect(isSummaryPending("  ")).toBe(true);
    expect(isSummaryPending("Completed 3 of 4.")).toBe(false);
  });
});
