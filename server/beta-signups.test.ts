import { beforeEach, describe, expect, it, vi } from "vitest";

process.env.APP_SESSION_SECRET = "test-session-secret-that-is-at-least-64-characters-long-for-tests-123456";

vi.mock("./db", async importOriginal => ({
  ...(await importOriginal<typeof import("./db")>()),
  addBetaSignup: vi.fn(async () => undefined),
  listBetaSignups: vi.fn(async () => [{ id: 1, email: "a@example.com", name: null, consentVersion: "v", createdAt: new Date("2026-11-17T10:00:00Z") }]),
  deleteBetaSignup: vi.fn(async () => true),
}));

const db = await import("./db");
const { appRouter } = await import("./routers");
const { resetLimitsForTests } = await import("./limits");
const { BETA_SIGNUP_CONSENT_VERSION } = await import("@shared/const");

const visitor = (ip = "203.0.113.50") => appRouter.createCaller({ req: { ip, headers: {}, socket: {} } as never, res: {} as never, coach: null });
const coach = (isAdmin: boolean) =>
  appRouter.createCaller({ req: { ip: "203.0.113.51", headers: {}, socket: {} } as never, res: {} as never, coach: { id: 7, isAdmin, isDemo: false } as never });

describe("Join the beta", () => {
  beforeEach(() => {
    resetLimitsForTests();
    vi.mocked(db.addBetaSignup).mockClear();
  });

  it("saves the email with the consent version, and answers the same for repeats", async () => {
    expect(await visitor().betaSignup.join({ email: " Coach@Example.com ", name: " Sam ", consent: true })).toEqual({ joined: true });
    expect(db.addBetaSignup).toHaveBeenCalledWith({ email: "Coach@Example.com", name: "Sam", consentVersion: BETA_SIGNUP_CONSENT_VERSION });
    expect(await visitor().betaSignup.join({ email: "coach@example.com", consent: true })).toEqual({ joined: true });
  });

  it("needs consent and a real email address", async () => {
    await expect(visitor().betaSignup.join({ email: "a@example.com", consent: false as never })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(visitor().betaSignup.join({ email: "not-an-email", consent: true })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(db.addBetaSignup).not.toHaveBeenCalled();
  });

  it("quietly ignores bots that fill the hidden field", async () => {
    expect(await visitor().betaSignup.join({ email: "bot@example.com", consent: true, website: "http://spam" })).toEqual({ joined: true });
    expect(db.addBetaSignup).not.toHaveBeenCalled();
  });

  it("allows 5 sign-ups per address per hour", async () => {
    for (let i = 0; i < 5; i++) await visitor("198.51.100.9").betaSignup.join({ email: `c${i}@example.com`, consent: true });
    await expect(visitor("198.51.100.9").betaSignup.join({ email: "c9@example.com", consent: true })).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
  });

  it("only the admin can see or remove sign-ups", async () => {
    await expect(visitor().admin.betaSignups.list()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(coach(false).admin.betaSignups.list()).rejects.toThrow(/Admin access required/);
    await expect(coach(false).admin.betaSignups.delete({ id: 1 })).rejects.toThrow(/Admin access required/);
    expect(db.deleteBetaSignup).not.toHaveBeenCalled();
    expect(await coach(true).admin.betaSignups.list()).toEqual([{ id: 1, email: "a@example.com", name: null, createdAt: "2026-11-17T10:00:00.000Z" }]);
    await coach(true).admin.betaSignups.delete({ id: 1 });
    expect(db.deleteBetaSignup).toHaveBeenCalledWith(1);
  });
});
