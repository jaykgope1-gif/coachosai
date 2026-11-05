import { beforeEach, describe, expect, it, vi } from "vitest";

process.env.APP_SESSION_SECRET = "test-session-secret-that-is-at-least-64-characters-long-for-tests-123456";

vi.mock("./db", async importOriginal => ({
  ...(await importOriginal<typeof import("./db")>()),
  getClientRow: vi.fn(),
  deleteClientCompletely: vi.fn(),
  deleteCoachCompletely: vi.fn(),
  getCoachByEmail: vi.fn(),
  consumeBetaInvite: vi.fn(),
  findUsableBetaInvite: vi.fn(),
  releaseBetaInvite: vi.fn(),
  createCoach: vi.fn(),
  listPhotosAwaitingDeletion: vi.fn(),
}));

const db = await import("./db");
const { appRouter } = await import("./routers");
const { hashPassword } = await import("./_core/auth");
const { resetLimitsForTests } = await import("./limits");

const coach = { id: 1, email: "coach@example.test", name: "Coach", passwordHash: hashPassword("right-password"), isAdmin: false };
const res = { cookie: vi.fn(), clearCookie: vi.fn() };

function caller(as: typeof coach | null = coach) {
  return appRouter.createCaller({
    req: { ip: "203.0.113.9", headers: {}, socket: {}, hostname: "localhost" } as never,
    res: res as never,
    coach: as as never,
  });
}

beforeEach(() => {
  resetLimitsForTests();
  vi.clearAllMocks();
  vi.mocked(db.listPhotosAwaitingDeletion).mockResolvedValue([]);
});

describe("delete client", () => {
  it("needs the client's name typed, and deletes only the coach's own client", async () => {
    vi.mocked(db.getClientRow).mockResolvedValue({ id: 7, name: "Sam E." } as never);

    await expect(caller().clients.delete({ clientId: 7, confirmName: "Sam" })).rejects.toThrow(/Type "Sam E\." exactly/);
    expect(db.deleteClientCompletely).not.toHaveBeenCalled();

    await caller().clients.delete({ clientId: 7, confirmName: " sam e. " });
    expect(db.deleteClientCompletely).toHaveBeenCalledWith(1, 7);

    vi.mocked(db.getClientRow).mockResolvedValue(undefined);
    await expect(caller().clients.delete({ clientId: 8, confirmName: "x" })).rejects.toThrow(/not on your roster/);
    await expect(caller(null).clients.delete({ clientId: 7, confirmName: "Sam E." })).rejects.toThrow(/log in/i);
  });
});

describe("delete my account", () => {
  it("needs the password and the word DELETE", async () => {
    await expect(caller().account.delete({ password: "right-password", confirmText: "delete" })).rejects.toThrow(/DELETE in capitals/);
    await expect(caller().account.delete({ password: "wrong", confirmText: "DELETE" })).rejects.toThrow(/password is not correct/);
    expect(db.deleteCoachCompletely).not.toHaveBeenCalled();
  });

  it("deletes everything of this coach and logs them out", async () => {
    vi.mocked(db.deleteCoachCompletely).mockResolvedValue({ clients: 3 });
    expect(await caller().account.delete({ password: "right-password", confirmText: "DELETE" })).toEqual({ deleted: true, clients: 3 });
    expect(db.deleteCoachCompletely).toHaveBeenCalledWith(1);
    expect(res.clearCookie).toHaveBeenCalled();
  });
});

describe("sign-up invites", () => {
  const signup = { name: "New Coach", email: "taken@example.test", password: "long-enough-pw", inviteCode: "COACHOS-ABC" };

  beforeEach(() => {
    vi.mocked(db.findUsableBetaInvite).mockReset().mockResolvedValue({ code: "COACHOS-ABC" } as never);
  });

  it("without a valid invite, says the same thing whether or not the email has an account", async () => {
    vi.mocked(db.findUsableBetaInvite).mockResolvedValue(undefined);
    vi.mocked(db.getCoachByEmail).mockResolvedValue({ id: 9 } as never);
    await expect(caller(null).auth.signup(signup)).rejects.toThrow(/invite code is invalid/);
    vi.mocked(db.getCoachByEmail).mockResolvedValue(undefined);
    await expect(caller(null).auth.signup(signup)).rejects.toThrow(/invite code is invalid/);
    expect(db.consumeBetaInvite).not.toHaveBeenCalled();
  });

  it("doesn't use up an invite when the email already has an account", async () => {
    vi.mocked(db.getCoachByEmail).mockResolvedValue({ id: 9 } as never);
    await expect(caller(null).auth.signup(signup)).rejects.toThrow(/already exists/);
    expect(db.consumeBetaInvite).not.toHaveBeenCalled();
  });

  it("gives the invite back if creating the account fails", async () => {
    vi.mocked(db.getCoachByEmail).mockResolvedValue(undefined);
    vi.mocked(db.consumeBetaInvite).mockResolvedValue({ code: "COACHOS-ABC" } as never);
    vi.mocked(db.createCoach).mockRejectedValue(new Error("database hiccup"));
    await expect(caller(null).auth.signup(signup)).rejects.toThrow(/database hiccup/);
    expect(db.releaseBetaInvite).toHaveBeenCalledWith("COACHOS-ABC");
  });
});
