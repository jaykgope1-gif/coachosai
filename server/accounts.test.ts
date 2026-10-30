import { beforeEach, describe, expect, it, vi } from "vitest";

process.env.APP_SESSION_SECRET = "test-session-secret-that-is-at-least-64-characters-long-for-tests-123456";

vi.mock("./db", async importOriginal => ({
  ...(await importOriginal<typeof import("./db")>()),
  endCoachSessions: vi.fn(),
  getCoachById: vi.fn(),
  listCoachesForAdmin: vi.fn(),
}));

const db = await import("./db");
const { appRouter } = await import("./routers");
const { hashPassword, verifyPassword, sessionCutoff, sessionStillValid, createSessionToken, verifySessionToken } = await import(
  "./_core/auth"
);
const { resetLimitsForTests } = await import("./limits");

const coach = { id: 1, email: "coach@example.test", name: "Coach", passwordHash: hashPassword("old-password"), isAdmin: false, isDemo: false };
const admin = { ...coach, id: 99, isAdmin: true };
const res = { cookie: vi.fn(), clearCookie: vi.fn() };
const caller = (as: object | null) =>
  appRouter.createCaller({ req: { ip: "203.0.113.5", headers: {}, socket: {}, hostname: "localhost" } as never, res: res as never, coach: as as never });

beforeEach(() => {
  resetLimitsForTests();
  vi.clearAllMocks();
});

describe("session cut-off", () => {
  it("rejects sessions started before the cut-off and keeps the device that triggered it", () => {
    const cutoff = sessionCutoff(1_700_000_000_400);
    expect(cutoff.getTime()).toBe(1_700_000_001_000);
    expect(sessionStillValid(1_700_000_000_900, cutoff)).toBe(false);
    expect(sessionStillValid(cutoff.getTime(), cutoff)).toBe(true);
    expect(sessionStillValid(1, null)).toBe(true);
    // A token issued exactly at the (current) cut-off still verifies.
    const now = sessionCutoff();
    expect(verifySessionToken(createSessionToken(coach, now.getTime()))?.iat).toBe(now.getTime());
  });
});

describe("change password", () => {
  it("needs the current password, a long-enough and different new one", async () => {
    await expect(caller(coach).account.changePassword({ currentPassword: "nope", newPassword: "brand-new-pass" })).rejects.toThrow(/current password is not correct/);
    await expect(caller(coach).account.changePassword({ currentPassword: "old-password", newPassword: "short" })).rejects.toThrow(/at least 8/);
    await expect(caller(coach).account.changePassword({ currentPassword: "old-password", newPassword: "old-password" })).rejects.toThrow(/different/);
    expect(db.endCoachSessions).not.toHaveBeenCalled();
  });

  it("stores only a hash, ends other sessions and keeps this device signed in", async () => {
    await caller(coach).account.changePassword({ currentPassword: "old-password", newPassword: "brand-new-pass" });
    const [id, cutoff, hash] = vi.mocked(db.endCoachSessions).mock.calls[0];
    expect(id).toBe(1);
    expect(hash).not.toContain("brand-new-pass");
    expect(verifyPassword("brand-new-pass", hash!)).toBe(true);
    const token = res.cookie.mock.calls[0][1] as string;
    expect(sessionStillValid(verifySessionToken(token)!.iat, cutoff)).toBe(true);
  });
});

describe("log out of all devices", () => {
  it("sets the cut-off and clears this browser's session", async () => {
    await caller(coach).account.logoutEverywhere();
    expect(db.endCoachSessions).toHaveBeenCalledWith(1, expect.any(Date));
    expect(res.clearCookie).toHaveBeenCalled();
  });
});

describe("founder password reset", () => {
  it("is admin-only and not for your own account", async () => {
    await expect(caller(coach).admin.coaches.resetPassword({ coachId: 2 })).rejects.toThrow(/Admin access required/);
    vi.mocked(db.getCoachById).mockResolvedValue(admin as never);
    await expect(caller(admin).admin.coaches.resetPassword({ coachId: 99 })).rejects.toThrow(/Change password/);
  });

  it("returns a temporary password once, stores only its hash, and never logs it", async () => {
    vi.mocked(db.getCoachById).mockResolvedValue({ ...coach, id: 2, email: "other@example.test" } as never);
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const result = await caller(admin).admin.coaches.resetPassword({ coachId: 2 });

    expect(result.temporaryPassword).toMatch(/^[a-km-zA-HJ-NP-Z2-9]{16}$/);
    const [, , hash] = vi.mocked(db.endCoachSessions).mock.calls[0];
    expect(verifyPassword(result.temporaryPassword, hash!)).toBe(true);
    expect(info.mock.calls.join(" ")).not.toContain(result.temporaryPassword);
    info.mockRestore();
  });
});
