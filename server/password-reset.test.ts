import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

process.env.APP_SESSION_SECRET = "test-session-secret-that-is-at-least-64-characters-long-for-tests-123456";

vi.mock("./db", async importOriginal => ({
  ...(await importOriginal<typeof import("./db")>()),
  getCoachByEmail: vi.fn(),
  createPasswordReset: vi.fn(async () => undefined),
  consumePasswordReset: vi.fn(),
  endCoachSessions: vi.fn(async () => undefined),
}));

const db = await import("./db");
const { appRouter } = await import("./routers");
const { emailResetConfigured, hashResetToken, resetEmail, resetLinkBase } = await import("./passwordReset");
const { resetLimitsForTests } = await import("./limits");
const { verifyPassword } = await import("./_core/auth");

const realFetch = globalThis.fetch;
const coach = { id: 7, email: "coach@example.com", name: "Coach", isAdmin: false, isDemo: false, sessionsValidAfter: null, passwordHash: "x" };
const caller = (ip = "203.0.113.40", host = "app.example.com") =>
  appRouter.createCaller({ req: { ip, headers: {}, socket: {}, protocol: "https", get: () => host } as never, res: {} as never, coach: null });
const settle = () => new Promise(resolve => setTimeout(resolve, 20));
let fetchMock: ReturnType<typeof vi.fn>;

function configure(env: Record<string, string | undefined>) {
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

beforeEach(() => {
  resetLimitsForTests();
  configure({ RESEND_API_KEY: "re_test", EMAIL_FROM: "CoachOS <hello@coachos.test>", APP_URL: "https://app.coachos.test/", NODE_ENV: "production" });
  fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: "email_1" }), { status: 200 }));
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  vi.mocked(db.getCoachByEmail).mockReset().mockImplementation(async email => (email.trim().toLowerCase() === coach.email ? (coach as never) : undefined));
  vi.mocked(db.createPasswordReset).mockClear();
  vi.mocked(db.endCoachSessions).mockClear();
  vi.mocked(db.consumePasswordReset).mockReset();
});
afterEach(() => {
  globalThis.fetch = realFetch;
  configure({ RESEND_API_KEY: undefined, EMAIL_FROM: undefined, APP_URL: undefined, NODE_ENV: "test" });
});

describe("when reset by email is available", () => {
  it("needs the Resend key and sender, plus APP_URL in production", () => {
    expect(emailResetConfigured()).toBe(true);
    configure({ APP_URL: undefined });
    expect(emailResetConfigured()).toBe(false);
    configure({ NODE_ENV: "development" });
    expect(emailResetConfigured()).toBe(true);
    configure({ RESEND_API_KEY: undefined });
    expect(emailResetConfigured()).toBe(false);
  });

  it("builds links from APP_URL, never from a Host header someone could forge", () => {
    expect(resetLinkBase({ protocol: "https", get: () => "evil.example" } as never)).toBe("https://app.coachos.test");
    configure({ APP_URL: undefined });
    expect(resetLinkBase({ protocol: "https", get: () => "evil.example" } as never)).toBeNull();
    configure({ NODE_ENV: "development" });
    expect(resetLinkBase({ protocol: "http", get: () => "localhost:3000" } as never)).toBe("http://localhost:3000");
  });

  it("the login page can ask, and requests are refused when it's off", async () => {
    expect(await caller().auth.emailResetAvailable()).toEqual({ available: true });
    configure({ RESEND_API_KEY: undefined });
    expect(await caller().auth.emailResetAvailable()).toEqual({ available: false });
    await expect(caller().auth.requestPasswordReset({ email: coach.email })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });
});

describe("asking for a reset link", () => {
  it("gives the same answer whether or not the account exists", async () => {
    const known = await caller().auth.requestPasswordReset({ email: "Coach@Example.com " });
    const unknown = await caller().auth.requestPasswordReset({ email: "nobody@example.com" });
    expect(known).toEqual({ sent: true });
    expect(unknown).toEqual(known);
    await settle();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("emails a 30-minute link through Resend, storing only a hash of the token", async () => {
    const before = Date.now();
    await caller().auth.requestPasswordReset({ email: coach.email });
    await settle();
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer re_test");
    const body = JSON.parse(String(init.body));
    expect(body).toMatchObject({ from: "CoachOS <hello@coachos.test>", to: ["coach@example.com"], subject: "Reset your CoachOS AI password" });
    const token = body.text.match(/https:\/\/app\.coachos\.test\/reset-password\/([\w-]{40,})/)[1];
    const [coachId, storedHash, expiresAt] = vi.mocked(db.createPasswordReset).mock.calls[0];
    expect(coachId).toBe(7);
    expect(storedHash).toBe(hashResetToken(token));
    expect(storedHash).not.toContain(token);
    expect(expiresAt.getTime() - before).toBeGreaterThanOrEqual(30 * 60 * 1000 - 50);
    expect(expiresAt.getTime() - before).toBeLessThanOrEqual(30 * 60 * 1000 + 1000);
  });

  it("sends at most 3 emails per address an hour, silently, and limits each address to 5 requests per 15 minutes", async () => {
    for (let i = 0; i < 5; i++) {
      expect(await caller(`198.51.100.${i}`).auth.requestPasswordReset({ email: coach.email })).toEqual({ sent: true });
    }
    await settle();
    expect(fetchMock).toHaveBeenCalledTimes(3);
    for (let i = 0; i < 5; i++) await caller("203.0.113.99").auth.requestPasswordReset({ email: `x${i}@example.com` });
    await expect(caller("203.0.113.99").auth.requestPasswordReset({ email: "x9@example.com" })).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
  });

  it("never emails the demo account, and survives the email service failing", async () => {
    vi.mocked(db.getCoachByEmail).mockResolvedValueOnce({ ...coach, isDemo: true } as never);
    await caller().auth.requestPasswordReset({ email: coach.email });
    await settle();
    expect(fetchMock).not.toHaveBeenCalled();
    fetchMock.mockResolvedValueOnce(new Response("bad key", { status: 401 }));
    await expect(caller("203.0.113.41").auth.requestPasswordReset({ email: coach.email })).resolves.toEqual({ sent: true });
    await settle();
  });

  it("the email says what it is and when it expires", () => {
    const email = resetEmail("https://app.coachos.test/reset-password/abc");
    expect(email.text).toContain("https://app.coachos.test/reset-password/abc");
    expect(email.text).toContain("expires in 30 minutes");
    expect(email.text).toContain("you can ignore this email");
  });
});

describe("choosing the new password", () => {
  const token = "t".repeat(43);

  it("sets it, signs out every device, and the link can't be used again", async () => {
    vi.mocked(db.consumePasswordReset).mockResolvedValueOnce(7).mockResolvedValueOnce(null);
    expect(await caller().auth.resetPassword({ token, password: "a-new-password-9" })).toEqual({ reset: true });
    expect(db.consumePasswordReset).toHaveBeenCalledWith(hashResetToken(token));
    const [coachId, cutoff, hash] = vi.mocked(db.endCoachSessions).mock.calls[0];
    expect(coachId).toBe(7);
    expect(cutoff).toBeInstanceOf(Date);
    expect(verifyPassword("a-new-password-9", hash!)).toBe(true);
    await expect(caller().auth.resetPassword({ token, password: "a-new-password-9" })).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "This reset link has expired or has already been used. Ask for a new one.",
    });
  });

  it("checks the password before using up the link", async () => {
    await expect(caller().auth.resetPassword({ token, password: "short" })).rejects.toMatchObject({ code: "BAD_REQUEST", message: expect.stringMatching(/at least/) });
    expect(db.consumePasswordReset).not.toHaveBeenCalled();
  });

  it("limits guesses from one address", async () => {
    vi.mocked(db.consumePasswordReset).mockResolvedValue(null);
    for (let i = 0; i < 10; i++) await expect(caller("203.0.113.77").auth.resetPassword({ token: `${token}${i}`, password: "a-new-password-9" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(caller("203.0.113.77").auth.resetPassword({ token, password: "a-new-password-9" })).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
  });
});
