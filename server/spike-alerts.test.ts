import { beforeEach, describe, expect, it, vi } from "vitest";

process.env.APP_SESSION_SECRET = "test-session-secret-that-is-at-least-64-characters-long-for-tests-123456";

vi.mock("./db", async importOriginal => ({
  ...(await importOriginal<typeof import("./db")>()),
  getCoachByEmail: vi.fn(async () => undefined),
  getClientByToken: vi.fn(async () => undefined),
  aiCallsToday: vi.fn(async () => 0),
  addCoachAiRequest: vi.fn(async () => 1),
}));
vi.mock("./_core/errorLog", async importOriginal => ({
  ...(await importOriginal<typeof import("./_core/errorLog")>()),
  sendAlert: vi.fn(async () => undefined),
}));

const db = await import("./db");
const { sendAlert } = await import("./_core/errorLog");
const { appRouter } = await import("./routers");
const { resetLimitsForTests } = await import("./limits");
const { noteEvent, noteAiUsage, resetSpikesForTests, SPIKE_RULES } = await import("./spikes");
const { reserveAiRequest } = await import("./aiBudget");

const caller = (ip: string) => appRouter.createCaller({ req: { ip, headers: {}, socket: {} } as never, res: { cookie: vi.fn() } as never, coach: null });
const alerts = () => vi.mocked(sendAlert).mock.calls.map(([key, text]) => `${key}: ${text}`);

beforeEach(() => {
  resetLimitsForTests();
  resetSpikesForTests();
  vi.mocked(sendAlert).mockClear();
});

describe("spike alerts to the founder", () => {
  it("one alert when failed logins pass 30 in 15 minutes, with no emails in it", async () => {
    for (let i = 0; i < 45; i++) await caller(`198.51.100.${i}`).auth.login({ email: `target${i % 3}@example.test`, password: "wrong" }).catch(() => undefined);
    const spike = alerts().filter(text => text.startsWith("spike:loginFailed"));
    expect(spike).toHaveLength(1);
    expect(spike[0]).not.toMatch(/@/);
  });

  it("alerts when an address gets blocked for guessing client links", async () => {
    for (let i = 0; i < 35; i++) await caller("203.0.113.40").checkIns.form({ token: `madeuplink${String(i).padStart(10, "0")}` }).catch(() => undefined);
    expect(alerts().filter(text => text.startsWith("spike:linkGuessing"))).toHaveLength(1);
  });

  it("counts in windows: a quiet day never alerts, a new window can alert again", () => {
    const start = Date.now();
    for (let i = 0; i < SPIKE_RULES.signup.threshold - 1; i++) noteEvent("signup", start);
    expect(sendAlert).not.toHaveBeenCalled();
    noteEvent("signup", start);
    noteEvent("signup", start);
    expect(sendAlert).toHaveBeenCalledTimes(1);
    for (let i = 0; i < SPIKE_RULES.signup.threshold; i++) noteEvent("signup", start + SPIKE_RULES.signup.windowMs + 1);
    expect(sendAlert).toHaveBeenCalledTimes(2);
  });

  it("AI usage: one alert at half, one at 80%, one when used up, each once a day", () => {
    noteAiUsage(299, 600, "2026-11-20");
    expect(sendAlert).not.toHaveBeenCalled();
    noteAiUsage(300, 600, "2026-11-20");
    noteAiUsage(301, 600, "2026-11-20");
    noteAiUsage(480, 600, "2026-11-20");
    noteAiUsage(600, 600, "2026-11-20");
    noteAiUsage(600, 600, "2026-11-20");
    expect(alerts()).toEqual([expect.stringContaining("half"), expect.stringContaining("80%"), expect.stringContaining("paused")]);
    noteAiUsage(300, 600, "2026-11-21");
    expect(sendAlert).toHaveBeenCalledTimes(4);
  });

  it("every AI request checks today's usage", async () => {
    vi.mocked(db.aiCallsToday).mockResolvedValue(350);
    await reserveAiRequest(4, "program");
    expect(alerts()[0]).toMatch(/half of the daily ceiling \(350 of 600/);
  });
});
