import { beforeEach, describe, expect, it, vi } from "vitest";

process.env.APP_SESSION_SECRET = "test-session-secret-that-is-at-least-64-characters-long-for-tests-123456";

vi.mock("./db", async importOriginal => ({
  ...(await importOriginal<typeof import("./db")>()),
  getCoachByEmail: vi.fn(),
  isInviteUsable: vi.fn(),
  consumeBetaInvite: vi.fn(),
  releaseBetaInvite: vi.fn(),
  createCoach: vi.fn(),
  getAccessRequest: vi.fn(),
  setAccessRequestStatus: vi.fn(async () => true),
  createBetaInvite: vi.fn(async (input: object) => ({ id: 1, ...input })),
}));

const db = await import("./db");
const { appRouter } = await import("./routers");
const { resetLimitsForTests } = await import("./limits");

let ip = 0;
const caller = (coach: unknown = null) =>
  appRouter.createCaller({ req: { ip: `198.51.100.${(ip++ % 250) + 1}`, headers: {}, socket: {} } as never, res: { cookie: vi.fn() } as never, coach: coach as never });
const signup = (email: string, inviteCode = "COACHOS-ABCDEF12") => caller().auth.signup({ name: "New Coach", email, password: "long-enough-pw", inviteCode });

beforeEach(() => {
  resetLimitsForTests();
  vi.mocked(db.getCoachByEmail).mockReset().mockResolvedValue(undefined);
  vi.mocked(db.isInviteUsable).mockReset().mockResolvedValue(true);
  vi.mocked(db.consumeBetaInvite).mockReset().mockResolvedValue({ code: "COACHOS-ABCDEF12" } as never);
  vi.mocked(db.createCoach).mockReset().mockImplementation(async input => ({ id: 50, isAdmin: false, ...input }) as never);
});

describe("sign-up doesn't reveal which emails have accounts (pen test #5)", () => {
  it("without a valid invite, an existing and an unknown email get the same answer", async () => {
    vi.mocked(db.isInviteUsable).mockResolvedValue(false);
    vi.mocked(db.getCoachByEmail).mockImplementation(async email => (email === "coach@example.test" ? ({ id: 3 } as never) : undefined));
    const existing = await signup("coach@example.test").catch(error => error);
    const unknown = await signup("nobody@example.test").catch(error => error);
    expect(existing.code).toBe("FORBIDDEN");
    expect(existing.message).toBe(unknown.message);
    expect(db.getCoachByEmail).not.toHaveBeenCalled();
  });
});

describe("invites made from a beta request only work for that email (pen test #7)", () => {
  it("Create invite locks the invite to the email that asked", async () => {
    vi.mocked(db.getAccessRequest).mockResolvedValue({ id: 4, name: "Naledi", email: "naledi@example.test", status: "new", inviteCode: null } as never);
    await caller({ id: 1, isAdmin: true }).admin.accessRequests.invite({ id: 4 });
    expect(db.createBetaInvite).toHaveBeenCalledWith(expect.objectContaining({ email: "naledi@example.test", maxUses: 1 }));
  });

  it("the email typed at sign-up is what the invite is checked against", async () => {
    await signup("naledi@example.test");
    expect(db.isInviteUsable).toHaveBeenCalledWith("COACHOS-ABCDEF12", "naledi@example.test");
    expect(db.consumeBetaInvite).toHaveBeenCalledWith("COACHOS-ABCDEF12", "naledi@example.test");
    vi.mocked(db.isInviteUsable).mockResolvedValue(false);
    await expect(signup("stranger@example.test")).rejects.toMatchObject({ code: "FORBIDDEN", message: expect.stringContaining("different email") });
    expect(db.createCoach).toHaveBeenCalledTimes(1);
  });
});

describe("app-wide sign-up limit", () => {
  it("allows 20 new accounts an hour across everyone, from any addresses", async () => {
    for (let i = 0; i < 20; i++) await expect(signup(`coach${i}@example.test`)).resolves.toMatchObject({ id: 50 });
    await expect(signup("coach21@example.test")).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
    expect(db.createCoach).toHaveBeenCalledTimes(20);
  });

  it("failed attempts don't use it up, so bots can't block real coaches", async () => {
    vi.mocked(db.isInviteUsable).mockResolvedValue(false);
    for (let i = 0; i < 40; i++) await signup(`bot${i}@example.test`).catch(() => undefined);
    vi.mocked(db.isInviteUsable).mockResolvedValue(true);
    await expect(signup("real@example.test")).resolves.toMatchObject({ id: 50 });
  });
});
