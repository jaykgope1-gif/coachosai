import { beforeEach, describe, expect, it, vi } from "vitest";
import { checkInConsentText } from "@shared/const";

process.env.APP_SESSION_SECRET = "test-session-secret-that-is-at-least-64-characters-long-for-tests-123456";

vi.mock("./db", async importOriginal => ({
  ...(await importOriginal<typeof import("./db")>()),
  getClientByToken: vi.fn(),
  findRecentDuplicateCheckIn: vi.fn(),
  createCheckIn: vi.fn(),
  checkInStreak: vi.fn(async () => 1),
}));
vi.mock("./checkInSummaries", () => ({ summarizeSavedCheckIn: vi.fn() }));

const db = await import("./db");
const { appRouter } = await import("./routers");
const { resetLimitsForTests } = await import("./limits");
const caller = appRouter.createCaller({ req: { ip: "198.51.100.30", headers: {}, socket: {} } as never, res: {} as never, coach: null });
const answers = { energy: 3, sessionsCompleted: 2, sleep: 3, pain: "sore knee", helpRequest: "" };

describe("check-in consent (POPIA: health information and the AI summary)", () => {
  beforeEach(() => {
    resetLimitsForTests();
    vi.mocked(db.getClientByToken).mockResolvedValue({ id: 9, coachId: 3, name: "Sam", goal: "G", daysPerWeek: 3 } as never);
    vi.mocked(db.findRecentDuplicateCheckIn).mockResolvedValue(null);
    vi.mocked(db.createCheckIn).mockReset().mockResolvedValue(1);
  });

  it("refuses a check-in without consent and saves nothing", async () => {
    await expect(caller.checkIns.submit({ token: "token-abcdefgh", consent: false as never, answers })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(caller.checkIns.submit({ token: "token-abcdefgh", answers } as never)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(db.createCheckIn).not.toHaveBeenCalled();
  });

  it("saves it once the client has agreed", async () => {
    await expect(caller.checkIns.submit({ token: "token-abcdefgh", consent: true, answers })).resolves.toMatchObject({ saved: true });
    expect(db.createCheckIn).toHaveBeenCalledTimes(1);
  });

  it("says plainly who sees the answers, that they may be health information, and that Google's AI summarises them", () => {
    const text = checkInConsentText("Thandi Nkosi");
    expect(text).toContain("Thandi will see these answers");
    expect(text).toContain("AI (Google Gemini)");
    expect(text).toContain("health information");
  });
});
