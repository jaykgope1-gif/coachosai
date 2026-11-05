import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";

process.env.APP_SESSION_SECRET = "test-session-secret-that-is-at-least-64-characters-long-for-tests-123456";

vi.mock("./db", async importOriginal => ({
  ...(await importOriginal<typeof import("./db")>()),
  getCoachById: vi.fn(),
  getCoachByEmail: vi.fn(),
  isSessionRevoked: vi.fn(),
  revokeSession: vi.fn(),
}));

const db = await import("./db");
const { appRouter } = await import("./routers");
const { coachFromRequest, createContext } = await import("./_core/context");
const { createSessionToken, verifySessionToken } = await import("./_core/auth");
const { resetLimitsForTests } = await import("./limits");
const { friendlyValidationMessage } = await import("./_core/validation");
const { alertSafe, resetAlertsForTests, sendAlert } = await import("./_core/errorLog");
const { SESSION_TTL_MS } = await import("@shared/const");

const coach = { id: 7, email: "c@example.com", name: "Coach", isAdmin: false, isDemo: false, sessionsValidAfter: null, passwordHash: "x" };
const requestWith = (token: string) => ({ headers: { cookie: `coachos_session=${token}` }, ip: "203.0.113.9", socket: {} }) as never;
const resStub = () => ({ cookie: vi.fn(), clearCookie: vi.fn() }) as never;

describe("sessions", () => {
  beforeEach(() => {
    vi.mocked(db.getCoachById).mockReset().mockResolvedValue(coach as never);
    vi.mocked(db.isSessionRevoked).mockReset().mockResolvedValue(false);
    vi.mocked(db.revokeSession).mockReset().mockResolvedValue(undefined);
  });

  it("last 7 days and carry their own id", () => {
    const payload = verifySessionToken(createSessionToken(coach))!;
    expect(payload.exp - payload.iat).toBe(SESSION_TTL_MS);
    expect(SESSION_TTL_MS).toBe(7 * 24 * 60 * 60 * 1000);
    expect(payload.sid.length).toBeGreaterThanOrEqual(16);
    expect(verifySessionToken(createSessionToken(coach))!.sid).not.toBe(payload.sid);
  });

  it("'Log out' ends this session on the server, so a copied cookie stops working", async () => {
    const token = createSessionToken(coach);
    const payload = verifySessionToken(token)!;
    await appRouter.createCaller({ req: requestWith(token), res: resStub(), coach: coach as never }).auth.logout();
    expect(db.revokeSession).toHaveBeenCalledWith(payload.sid, new Date(payload.exp));

    vi.mocked(db.isSessionRevoked).mockResolvedValue(true);
    expect(await coachFromRequest(requestWith(token))).toBeNull();
  });

  it("when the database is unreachable, a logged-in coach is told to retry, not logged out", async () => {
    vi.mocked(db.getCoachById).mockRejectedValue(new Error("connect ECONNREFUSED"));
    const ctx = await createContext({ req: requestWith(createSessionToken(coach)), res: resStub() } as never);
    expect(ctx).toMatchObject({ coach: null, sessionUnavailable: true });
    const caller = appRouter.createCaller(ctx);
    await expect(caller.auth.me()).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    await expect(caller.clients.list()).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });

  it("with no session at all, the same outage still looks logged out (nothing to keep)", async () => {
    const ctx = await createContext({ req: { headers: {}, socket: {} }, res: resStub() } as never);
    expect(ctx).toMatchObject({ coach: null, sessionUnavailable: false });
  });
});

describe("login attempts per account", () => {
  beforeEach(() => {
    resetLimitsForTests();
    vi.mocked(db.getCoachByEmail).mockReset().mockResolvedValue(undefined);
  });

  it("run out after 20 an hour even when every guess comes from a new address", async () => {
    const attempt = (i: number) =>
      appRouter
        .createCaller({ req: { ip: `198.51.100.${i}`, headers: {}, socket: {} } as never, res: resStub(), coach: null })
        .auth.login({ email: "Target@Example.com", password: `guess-${i}` });
    for (let i = 0; i < 20; i++) await expect(attempt(i)).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(attempt(99)).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
  });

  it("can't be used to lock a coach out: their own device still gets in, and correct logins never count", async () => {
    const { hashPassword } = await import("./_core/auth");
    const real = { ...coach, email: "target@example.com", passwordHash: hashPassword("the-right-password") };
    vi.mocked(db.getCoachByEmail).mockResolvedValue(real as never);
    vi.spyOn(db, "touchCoachLogin").mockResolvedValue(undefined);
    const from = (ip: string, password: string) =>
      appRouter.createCaller({ req: { ip, headers: {}, socket: {} } as never, res: resStub(), coach: null }).auth.login({ email: "target@example.com", password });

    // Logging in successfully many times never locks anyone out.
    for (let i = 0; i < 25; i++) await expect(from(`203.0.113.${50 + (i % 5)}`, "the-right-password")).resolves.toMatchObject({ id: 7 });
    // An attacker spreads 20 wrong guesses over many addresses...
    for (let i = 0; i < 20; i++) await expect(from(`198.51.100.${i}`, `guess-${i}`)).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    // ...the coach's usual device still gets in, a brand-new address (the attacker's next one) does not.
    await expect(from("203.0.113.50", "the-right-password")).resolves.toMatchObject({ id: 7 });
    await expect(from("192.0.2.77", "the-right-password")).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
  });
});

describe("plain-English input errors", () => {
  it("replace the technical list with one sentence", () => {
    expect(friendlyValidationMessage([{ code: "too_big", origin: "string", maximum: 5000, path: ["body"], message: "Too big: expected string to have <=5000 characters" }])).toBe(
      "The notes: too long (at most 5000 characters)."
    );
    expect(friendlyValidationMessage([{ code: "too_small", origin: "number", minimum: 1, path: ["answers", "energy"], message: "Too small: expected number to be >=1" }])).toBe("Energy must be at least 1.");
    expect(friendlyValidationMessage([{ code: "invalid_value", path: ["consent"], message: "Invalid input: expected true" }])).toBe("Please tick the consent box.");
    expect(friendlyValidationMessage([{ code: "custom", path: ["entry", "loggedOn"], message: "Choose a date from the last 60 days." }])).toBe("Choose a date from the last 60 days.");
  });

  it("reach the caller in place of the raw list", async () => {
    const caller = appRouter.createCaller({ req: { ip: "203.0.113.20", headers: {}, socket: {} } as never, res: resStub(), coach: null });
    await expect(
      caller.checkIns.submit({ token: "token-abcdefgh", consent: true, answers: { energy: 0, sessionsCompleted: 1, sleep: 3, pain: "", helpRequest: "" } })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
});

describe("oversized requests", () => {
  it("get 413 'too much to send', not a server error", async () => {
    const app = express();
    app.use(express.json({ limit: "1kb" }));
    app.post("/x", (_req, res) => res.json({ ok: true }));
    // Same error handler shape as server/_core/index.ts.
    const { default: handlerSource } = await import("node:fs").then(fs => ({ default: fs.readFileSync(new URL("./_core/index.ts", import.meta.url), "utf8") }));
    expect(handlerSource).toMatch(/entity\.too\.large[\s\S]*status\(413\)/);
    app.use((error: { type?: string }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
      if (error.type === "entity.too.large") return res.status(413).json({ error: { message: "too much" } });
      res.status(500).end();
    });
    const server = app.listen(0);
    const { port } = server.address() as AddressInfo;
    const res = await fetch(`http://127.0.0.1:${port}/x`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ a: "x".repeat(5000) }) });
    server.close();
    expect(res.status).toBe(413);
  });
});

describe("error alerts", () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response("ok"));
  beforeEach(() => {
    resetAlertsForTests();
    fetchMock.mockClear();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.ALERT_WEBHOOK_URL;
  });

  it("are off unless ALERT_WEBHOOK_URL is set", async () => {
    await sendAlert("k", "boom");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("send at most one per kind of failure every 15 minutes", async () => {
    process.env.ALERT_WEBHOOK_URL = "https://hooks.example.test/abc";
    await sendAlert("k", "boom", 0);
    await sendAlert("k", "boom", 60_000);
    await sendAlert("other", "boom", 60_000);
    await sendAlert("k", "boom", 16 * 60_000);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ text: "CoachOS: boom", content: "CoachOS: boom" });
  });

  it("never include a failed query's values", () => {
    expect(alertSafe("Failed query: select * from clients where name = ? params: Sam Example")).not.toMatch(/Sam/);
    expect(alertSafe("connect ECONNREFUSED params: secret")).toBe("connect ECONNREFUSED");
  });
});
