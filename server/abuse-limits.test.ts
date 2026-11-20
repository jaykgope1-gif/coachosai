import { beforeEach, describe, expect, it, vi } from "vitest";

process.env.APP_SESSION_SECRET = "test-session-secret-that-is-at-least-64-characters-long-for-tests-123456";

vi.mock("./db", async importOriginal => ({
  ...(await importOriginal<typeof import("./db")>()),
  getCoachByEmail: vi.fn(),
  isInviteUsable: vi.fn(async () => true),
  createFeedback: vi.fn(async () => 1),
  getPublicProgram: vi.fn(),
  getCheckInById: vi.fn(),
  getClientRow: vi.fn(),
  aiCallsToday: vi.fn(async () => 0),
  addCoachAiRequest: vi.fn(async () => 1),
}));
vi.mock("./ai", async importOriginal => ({
  ...(await importOriginal<typeof import("./ai")>()),
  draftCheckInReply: vi.fn(async () => "Hi!"),
}));
vi.mock("./_core/auth", async importOriginal => {
  const original = await importOriginal<typeof import("./_core/auth")>();
  return { ...original, verifyPassword: vi.fn(original.verifyPassword) };
});

const db = await import("./db");
const ai = await import("./ai");
const auth = await import("./_core/auth");
const { appRouter } = await import("./routers");
const { resetLimitsForTests } = await import("./limits");

const coach = { id: 3, email: "c@example.com", name: "Coach", isAdmin: false } as never;
const ctx = (ip: string, signedIn = false) => ({ req: { ip, headers: {}, socket: {} } as never, res: { cookie: vi.fn() } as never, coach: signedIn ? coach : null });
const tooMany = { code: "TOO_MANY_REQUESTS" };

beforeEach(() => {
  resetLimitsForTests();
  vi.mocked(db.getCoachByEmail).mockReset();
});

describe("sign-up is rate limited per address", () => {
  it("allows 10 attempts an hour, then refuses before touching the database", async () => {
    vi.mocked(db.getCoachByEmail).mockResolvedValue({ id: 1 } as never); // "already exists": a quick refusal
    const caller = appRouter.createCaller(ctx("198.51.100.40"));
    const signup = () => caller.auth.signup({ name: "New Coach", email: "x@example.test", password: "long-enough-pw", inviteCode: "COACHOS-X" });
    for (let i = 0; i < 10; i++) await expect(signup()).rejects.toMatchObject({ code: "CONFLICT" });
    vi.mocked(db.getCoachByEmail).mockClear();
    await expect(signup()).rejects.toMatchObject(tooMany);
    expect(db.getCoachByEmail).not.toHaveBeenCalled();
    // A different address is unaffected.
    await expect(appRouter.createCaller(ctx("198.51.100.41")).auth.signup({ name: "New Coach", email: "x@example.test", password: "long-enough-pw", inviteCode: "COACHOS-X" })).rejects.toMatchObject({ code: "CONFLICT" });
  });
});

describe("login doesn't reveal which emails have accounts", () => {
  it("checks a password even when there's no such account", async () => {
    vi.mocked(db.getCoachByEmail).mockResolvedValue(undefined);
    vi.mocked(auth.verifyPassword).mockClear();
    await expect(appRouter.createCaller(ctx("198.51.100.42")).auth.login({ email: "nobody@example.test", password: "whatever-pw" })).rejects.toMatchObject({
      code: "UNAUTHORIZED",
      message: "That email and password combination did not match.",
    });
    expect(auth.verifyPassword).toHaveBeenCalledWith("whatever-pw", expect.stringMatching(/^scrypt\$/));
  });
});

describe("feedback, public program pages and AI bursts are rate limited", () => {
  it("allows 20 feedback messages an hour per coach", async () => {
    const caller = appRouter.createCaller(ctx("198.51.100.43", true));
    const send = () => caller.feedback.create({ page: "/dashboard", message: "Hi", device: "test" });
    for (let i = 0; i < 20; i++) await send();
    await expect(send()).rejects.toMatchObject(tooMany);
  });

  it("allows 120 program page loads an hour per link and address", async () => {
    vi.mocked(db.getPublicProgram).mockResolvedValue({ title: "P" } as never);
    const caller = appRouter.createCaller(ctx("198.51.100.44"));
    for (let i = 0; i < 120; i++) await caller.publicPrograms.get({ token: "token-token-token-1" });
    await expect(caller.publicPrograms.get({ token: "token-token-token-1" })).rejects.toMatchObject(tooMany);
  });

  it("stops more than 30 AI requests in 10 minutes from one coach, before calling the AI", async () => {
    vi.mocked(db.getCheckInById).mockResolvedValue({ id: 5, clientId: 9, answers: { energy: 3, sleep: 3, sessionsCompleted: 3, pain: "", helpRequest: "" }, flagReason: "" } as never);
    vi.mocked(db.getClientRow).mockResolvedValue({ id: 9, coachId: 3, name: "Sam", goal: "G", daysPerWeek: 3 } as never);
    const caller = appRouter.createCaller(ctx("198.51.100.45", true));
    for (let i = 0; i < 30; i++) await caller.checkIns.suggestReply({ checkInId: 5 });
    vi.mocked(ai.draftCheckInReply).mockClear();
    await expect(caller.checkIns.suggestReply({ checkInId: 5 })).rejects.toMatchObject(tooMany);
    expect(ai.draftCheckInReply).not.toHaveBeenCalled();
  });
});
