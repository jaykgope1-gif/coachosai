import { beforeEach, describe, expect, it, vi } from "vitest";
import { describeDevice } from "@shared/activity";

process.env.APP_SESSION_SECRET = "test-session-secret-that-is-at-least-64-characters-long-for-tests-123456";

vi.mock("./db", async importOriginal => ({
  ...(await importOriginal<typeof import("./db")>()),
  insertActivity: vi.fn(async () => undefined),
  listActivity: vi.fn(async () => []),
  getCoachByEmail: vi.fn(),
  touchCoachLogin: vi.fn(async () => undefined),
  endCoachSessions: vi.fn(async () => undefined),
  getCoachById: vi.fn(),
}));

const db = await import("./db");
const { appRouter } = await import("./routers");
const { resetLimitsForTests } = await import("./limits");
const { hashPassword } = await import("./_core/auth");

const PASSWORD = "secret-password-123";
const coach = { id: 7, email: "thandi@example.test", name: "Thandi", isAdmin: false, isDemo: false, sessionsValidAfter: null, passwordHash: hashPassword(PASSWORD) };
const founder = { ...coach, id: 1, isAdmin: true };
const android = "Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36";
const as = (who: unknown, ip = "203.0.113.10") =>
  appRouter.createCaller({ req: { ip, headers: { "user-agent": android }, socket: {} } as never, res: { cookie: vi.fn(), clearCookie: vi.fn() } as never, coach: who as never });
const recorded = () => vi.mocked(db.insertActivity).mock.calls.map(([row]) => row);

beforeEach(() => {
  resetLimitsForTests();
  vi.mocked(db.insertActivity).mockClear();
  vi.mocked(db.getCoachByEmail).mockReset().mockResolvedValue(coach as never);
});

describe("activity log", () => {
  it("records logins and wrong passwords with address and device, never the password", async () => {
    await as(null).auth.login({ email: coach.email, password: PASSWORD });
    await as(null, "198.51.100.5").auth.login({ email: coach.email, password: "wrong-guess-1" }).catch(() => undefined);
    vi.mocked(db.getCoachByEmail).mockResolvedValue(undefined);
    await as(null, "198.51.100.6").auth.login({ email: "typo@example.test", password: "wrong-guess-2" }).catch(() => undefined);
    expect(recorded()).toEqual([
      { coachId: 7, event: "login", ip: "203.0.113.10", device: "Chrome on Android", detail: "" },
      { coachId: 7, event: "login_failed", ip: "198.51.100.5", device: "Chrome on Android", detail: "" },
      { coachId: null, event: "login_failed", ip: "198.51.100.6", device: "Chrome on Android", detail: "no account with that email" },
    ]);
    // Neither the passwords nor the email someone typed are stored.
    expect(JSON.stringify(recorded())).not.toMatch(/secret-password|wrong-guess|typo@|thandi@/);
  });

  it("records password changes and founder actions", async () => {
    await as(coach).account.changePassword({ currentPassword: PASSWORD, newPassword: "another-password-456" });
    vi.mocked(db.getCoachById).mockResolvedValue({ ...coach, id: 9 } as never);
    await as(founder).admin.coaches.resetPassword({ coachId: 9 });
    expect(recorded().map(row => [row.event, row.coachId, row.detail])).toEqual([
      ["password_changed", 7, ""],
      ["admin_password_reset", 1, "coach #9"],
    ]);
  });

  it("can only be read by the founder", async () => {
    await expect(as(null).admin.activityLog({ filter: "all" })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(as(coach).admin.activityLog({ filter: "all" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(as(founder).admin.activityLog({ filter: "failed" })).resolves.toEqual([]);
    expect(db.listActivity).toHaveBeenCalledWith({ events: ["login_failed", "login_locked"], limit: 300 });
  });

  it("a logging failure never stops someone logging in", async () => {
    vi.mocked(db.insertActivity).mockRejectedValueOnce(new Error("database hiccup"));
    await expect(as(null).auth.login({ email: coach.email, password: PASSWORD })).resolves.toMatchObject({ id: 7 });
  });

  it("describes devices in a few words, never the full browser string", () => {
    expect(describeDevice(android)).toBe("Chrome on Android");
    expect(describeDevice("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1")).toBe("Safari on iPhone");
    expect(describeDevice("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36 Edg/130.0")).toBe("Edge on Windows");
    expect(describeDevice("curl/8.5.0")).toBe("Script or bot");
    expect(describeDevice(undefined)).toBe("Unknown device");
  });
});
