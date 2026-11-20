import { beforeEach, describe, expect, it, vi } from "vitest";
import { PRICING_SURVEY_PAGE } from "@shared/beta";

process.env.APP_SESSION_SECRET = "test-session-secret-that-is-at-least-64-characters-long-for-tests-123456";

vi.mock("./db", async importOriginal => ({
  ...(await importOriginal<typeof import("./db")>()),
  hasAnsweredSurvey: vi.fn(async () => false),
  createFeedback: vi.fn(async () => 1),
  coachActivity: vi.fn(async () => []),
}));

const db = await import("./db");
const { appRouter } = await import("./routers");
const { resetLimitsForTests } = await import("./limits");

const DAY = 24 * 60 * 60 * 1000;
const coach = (over: object = {}) => ({ id: 4, email: "c@example.test", name: "Coach", isAdmin: false, createdAt: new Date(Date.now() - 20 * DAY), ...over }) as never;
const as = (who: unknown) => appRouter.createCaller({ req: { ip: "198.51.100.70", headers: {}, socket: {} } as never, res: {} as never, coach: who as never });

beforeEach(() => {
  resetLimitsForTests();
  vi.mocked(db.hasAnsweredSurvey).mockReset().mockResolvedValue(false);
  vi.mocked(db.createFeedback).mockClear();
});

describe("pricing survey", () => {
  it("is shown after 14 days to coaches who haven't answered", async () => {
    expect(await as(coach()).survey.status()).toEqual({ show: true, price: "R299 a month" });
  });
  it("isn't shown to new coaches, the founder, or anyone who answered", async () => {
    expect((await as(coach({ createdAt: new Date(Date.now() - 5 * DAY) })).survey.status()).show).toBe(false);
    expect((await as(coach({ isAdmin: true })).survey.status()).show).toBe(false);
    vi.mocked(db.hasAnsweredSurvey).mockResolvedValue(true);
    expect((await as(coach()).survey.status()).show).toBe(false);
  });
  it("saves one readable answer to feedback, and ignores a second", async () => {
    await as(coach()).survey.submit({ disappointment: "Very disappointed", wouldPay: "Maybe", whatWouldMakeItYes: "Invoicing" });
    expect(db.createFeedback).toHaveBeenCalledWith(
      expect.objectContaining({ coachId: 4, page: PRICING_SURVEY_PAGE, message: expect.stringContaining("Would pay R299 a month: Maybe") })
    );
    vi.mocked(db.hasAnsweredSurvey).mockResolvedValue(true);
    await as(coach()).survey.submit({ disappointment: "Very disappointed", wouldPay: "Yes" });
    expect(db.createFeedback).toHaveBeenCalledTimes(1);
  });
  it("only accepts the offered answers", async () => {
    await expect(as(coach()).survey.submit({ disappointment: "Meh" as never, wouldPay: "Yes" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
});

describe("beta activity page", () => {
  it("is admin-only, checked on the server", async () => {
    await expect(as(coach()).admin.activity()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(as(null).admin.activity()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(as(coach({ isAdmin: true })).admin.activity()).resolves.toEqual([]);
  });
});
