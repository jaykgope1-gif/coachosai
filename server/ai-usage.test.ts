import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

process.env.APP_SESSION_SECRET = "test-session-secret-that-is-at-least-64-characters-long-for-tests-123456";

vi.mock("./db", async importOriginal => ({
  ...(await importOriginal<typeof import("./db")>()),
  recordAiUsage: vi.fn(async () => undefined),
  listAiUsage: vi.fn(),
  takeAiSlot: vi.fn(async () => true),
}));

const db = await import("./db");
const { summarizeCheckIn } = await import("./ai");
const { appRouter } = await import("./routers");

const answers = { energy: 3, sessionsCompleted: 2, sleep: 3, pain: "None", helpRequest: "" };
const realFetch = globalThis.fetch;

beforeEach(() => {
  process.env.GEMINI_API_KEY = "test-key-not-real";
  vi.mocked(db.recordAiUsage).mockClear();
});
afterEach(() => {
  globalThis.fetch = realFetch;
  delete process.env.GEMINI_API_KEY;
});

describe("global daily call ceiling", () => {
  it("can't be overshot by a burst: each call takes its slot before it is sent", async () => {
    // A stand-in for the database's atomic "take a slot if under the limit".
    let used = 0;
    vi.mocked(db.takeAiSlot).mockImplementation(async (_coach, _kind, limit) => {
      await new Promise(resolve => setTimeout(resolve, 1));
      if (used >= limit) return false;
      used += 1;
      return true;
    });
    process.env.AI_DAILY_CALL_LIMIT = "10";
    const fetchMock = vi.fn(async () => {
      await new Promise(resolve => setTimeout(resolve, 30));
      return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ summary: "ok", flag: "ok", flagReason: "" }) } }] }), { status: 200 });
    });
    globalThis.fetch = fetchMock as typeof fetch;
    const results = await Promise.allSettled(Array.from({ length: 40 }, () => summarizeCheckIn({ clientName: "S", goal: "g", sessionsPlanned: 3, answers })));
    expect(fetchMock).toHaveBeenCalledTimes(10);
    expect(results.filter(r => r.status === "fulfilled")).toHaveLength(10);
    delete process.env.AI_DAILY_CALL_LIMIT;
    vi.mocked(db.takeAiSlot).mockReset().mockResolvedValue(true);
  });
});

describe("AI usage counting", () => {
  it("counts each request with its token totals", async () => {
    globalThis.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          choices: [{ message: { content: JSON.stringify({ summary: "Solid week.", flag: "ok", flagReason: "" }) } }],
          usage: { prompt_tokens: 210, completion_tokens: 40 },
        }),
        { status: 200 }
      )
    ) as typeof fetch;

    await summarizeCheckIn({ clientName: "Sam E.", goal: "Strength", sessionsPlanned: 3, answers });
    expect(db.recordAiUsage).toHaveBeenCalledTimes(1);
    expect(db.recordAiUsage).toHaveBeenCalledWith({ kind: "summary", ok: true, inputTokens: 210, outputTokens: 40 });
  });

  it("counts failed requests too, including the retry", async () => {
    globalThis.fetch = vi.fn(async () => new Response(JSON.stringify({ error: { message: "quota" } }), { status: 429 })) as typeof fetch;
    await expect(summarizeCheckIn({ clientName: "Sam E.", goal: "Strength", sessionsPlanned: 3, answers })).rejects.toThrow();
    expect(db.recordAiUsage).toHaveBeenCalledTimes(2);
    expect(vi.mocked(db.recordAiUsage).mock.calls.every(([entry]) => entry.ok === false)).toBe(true);
  });

  it("sends nothing and counts nothing when no key is set", async () => {
    delete process.env.GEMINI_API_KEY;
    globalThis.fetch = vi.fn() as typeof fetch;
    await expect(summarizeCheckIn({ clientName: "Sam E.", goal: "Strength", sessionsPlanned: 3, answers })).rejects.toThrow(/GEMINI_API_KEY/);
    expect(globalThis.fetch).not.toHaveBeenCalled();
    expect(db.recordAiUsage).not.toHaveBeenCalled();
  });
});

describe("admin AI usage page", () => {
  const caller = (coach: object) =>
    appRouter.createCaller({ req: { ip: "203.0.113.4", headers: {}, socket: {} } as never, res: {} as never, coach: coach as never });

  it("is admin-only and estimates cost from tokens", async () => {
    await expect(caller({ id: 1, isAdmin: false }).admin.aiUsage()).rejects.toThrow(/Admin access required/);
    vi.mocked(db.listAiUsage).mockResolvedValue([
      { id: 1, day: "2026-10-30", kind: "program", calls: 2, failures: 0, inputTokens: 1_000_000, outputTokens: 1_000_000 },
    ] as never);
    const result = await caller({ id: 9, isAdmin: true }).admin.aiUsage();
    expect(result.rows[0].estimatedUsd).toBeCloseTo(3.5);
  });
});
