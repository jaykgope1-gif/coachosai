import { beforeEach, describe, expect, it, vi } from "vitest";

process.env.APP_SESSION_SECRET = "test-session-secret-that-is-at-least-64-characters-long-for-tests-123456";

vi.mock("./db", async importOriginal => ({
  ...(await importOriginal<typeof import("./db")>()),
  getCoachByEmail: vi.fn(),
  touchCoachLogin: vi.fn(async () => undefined),
}));
vi.mock("./_core/errorLog", async importOriginal => ({
  ...(await importOriginal<typeof import("./_core/errorLog")>()),
  sendAlert: vi.fn(async () => undefined),
}));

const db = await import("./db");
const { sendAlert } = await import("./_core/errorLog");
const { appRouter } = await import("./routers");
const { resetLimitsForTests } = await import("./limits");
const { createDeviceToken, createSessionToken, hashPassword, isKnownDevice, verifySessionToken } = await import("./_core/auth");
const { DEVICE_COOKIE } = await import("@shared/const");

const PASSWORD = "the-real-password-123";
const coach = { id: 7, email: "thandi@example.test", name: "Thandi", isAdmin: false, isDemo: false, sessionsValidAfter: null, passwordHash: hashPassword(PASSWORD) };

function login(ip: string, password: string, cookie = "") {
  const res = { cookie: vi.fn(), clearCookie: vi.fn() };
  const call = appRouter
    .createCaller({ req: { ip, headers: cookie ? { cookie } : {}, socket: {} } as never, res: res as never, coach: null })
    .auth.login({ email: "Thandi@Example.test", password });
  return { call, res };
}

/** A stranger guesses from 25 different addresses (a botnet or a mobile network). */
async function attack() {
  for (let i = 1; i <= 25; i++) await login(`198.51.100.${i}`, `wrong-guess-${i}`).call.catch(() => undefined);
}

beforeEach(() => {
  resetLimitsForTests();
  vi.mocked(db.getCoachByEmail).mockReset().mockResolvedValue(coach as never);
  vi.mocked(sendAlert).mockClear();
});

describe("a stranger can't lock a coach out (pen test #2)", () => {
  it("the real coach still logs in on a device they've used before", async () => {
    const first = login("203.0.113.50", PASSWORD);
    await first.call;
    const [, deviceToken] = first.res.cookie.mock.calls.find(([name]) => name === DEVICE_COOKIE)!;
    await attack();
    const again = login("203.0.113.77", PASSWORD, `${DEVICE_COOKIE}=${deviceToken}`);
    await expect(again.call).resolves.toMatchObject({ id: 7 });
  });

  it("a new device (the attacker's) stays locked, even with the right password", async () => {
    await attack();
    await expect(login("203.0.113.78", PASSWORD).call).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS", message: expect.stringContaining("used CoachOS on before") });
  });

  it("guessing still runs out after 20 wrong passwords an hour, from any addresses", async () => {
    for (let i = 0; i < 20; i++) await expect(login(`198.51.100.${i}`, `guess-${i}`).call).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(login("198.51.100.99", "guess-99").call).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
  });

  it("successful logins don't count towards the lock", async () => {
    for (let i = 0; i < 30; i++) await login(`203.0.113.${i}`, PASSWORD).call;
    await expect(login("203.0.113.200", PASSWORD).call).resolves.toMatchObject({ id: 7 });
  });

  it("tells the founder once when an account gets locked, without the email", async () => {
    await attack();
    expect(sendAlert).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(vi.mocked(sendAlert).mock.calls)).not.toMatch(/thandi/i);
  });

  it("the device pass only works for its own coach, can't be forged, and isn't a login", () => {
    const token = createDeviceToken(7);
    expect(isKnownDevice(token, 7)).toBe(true);
    expect(isKnownDevice(token, 8)).toBe(false);
    const [body, sig] = token.split(".");
    const forged = `${Buffer.from(JSON.stringify({ coachId: 8, iat: Date.now(), n: "x" })).toString("base64url")}.${sig}`;
    expect(isKnownDevice(forged, 8)).toBe(false);
    expect(isKnownDevice(`${body}.`, 7)).toBe(false);
    expect(isKnownDevice(token, 7, Date.now() + 181 * 24 * 60 * 60 * 1000)).toBe(false);
    // A session token isn't a device pass, and a device pass isn't a session.
    expect(isKnownDevice(createSessionToken(coach), 7)).toBe(false);
    expect(verifySessionToken(token)).toBeNull();
  });
});
