import { createServer, type Server } from "node:http";
import express from "express";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_BATCH_CALLS } from "@shared/const";

process.env.APP_SESSION_SECRET = "test-session-secret-that-is-at-least-64-characters-long-for-tests-123456";

const REAL_LINK = "realclientlink0000000001";
const REAL_PROGRAM = "realprogramlink000000000000000001";
vi.mock("./db", async importOriginal => ({
  ...(await importOriginal<typeof import("./db")>()),
  getClientByToken: vi.fn(async (token: string) =>
    token === REAL_LINK ? { id: 7, coachId: 2, name: "Sipho D.", goal: "Strength", daysPerWeek: 3 } : undefined
  ),
  getCoachName: vi.fn(async () => "Thandi"),
  getPublicProgram: vi.fn(async (token: string) => (token === REAL_PROGRAM ? { title: "Strength" } : null)),
}));

const db = await import("./db");
const { appRouter } = await import("./routers");
const { MAX_KEYS_PER_KIND, enforceLimit, limiterEntries, resetLimitsForTests } = await import("./limits");

const caller = (ip: string) => appRouter.createCaller({ req: { ip, headers: {}, socket: {} } as never, res: {} as never, coach: null });
const guess = (i: number) => `madeuplink${String(i).padStart(14, "0")}`;

beforeEach(() => {
  resetLimitsForTests();
  vi.mocked(db.getClientByToken).mockClear();
});

describe("guessing private links (pen test #1)", () => {
  it("after 30 wrong links an address can't look up any link for an hour, before touching the database", async () => {
    for (let i = 0; i < 30; i++) await expect(caller("203.0.113.5").checkIns.form({ token: guess(i) })).rejects.toMatchObject({ code: "NOT_FOUND" });
    const lookups = vi.mocked(db.getClientByToken).mock.calls.length;
    await expect(caller("203.0.113.5").checkIns.form({ token: guess(99) })).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
    // Even a real link is refused from that address, and the database isn't asked.
    await expect(caller("203.0.113.5").checkIns.form({ token: REAL_LINK })).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
    await expect(caller("203.0.113.5").clientLogs.view({ token: REAL_LINK })).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
    await expect(caller("203.0.113.5").publicPrograms.get({ token: REAL_PROGRAM })).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
    expect(vi.mocked(db.getClientByToken).mock.calls.length).toBe(lookups);
    // Other addresses (the real client on their phone) are unaffected.
    await expect(caller("198.51.100.20").checkIns.form({ token: REAL_LINK })).resolves.toMatchObject({ clientName: "Sipho" });
  });

  it("wrong links count across every kind of public page", async () => {
    for (let i = 0; i < 10; i++) await caller("203.0.113.6").checkIns.form({ token: guess(i) }).catch(() => undefined);
    for (let i = 10; i < 20; i++) await caller("203.0.113.6").publicPrograms.get({ token: `${guess(i)}aaaaaaaa` }).catch(() => undefined);
    for (let i = 20; i < 30; i++) await caller("203.0.113.6").clientLogs.view({ token: guess(i) }).catch(() => undefined);
    await expect(caller("203.0.113.6").checkIns.form({ token: guess(31) })).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
  });

  it("a real client opening their own link many times never trips it", async () => {
    for (let i = 0; i < 50; i++) await caller("203.0.113.7").checkIns.form({ token: REAL_LINK });
    await expect(caller("203.0.113.7").checkIns.form({ token: guess(1) })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("rate limiter memory", () => {
  it("stays under its ceiling however many made-up links are tried, and stays fast", () => {
    const started = Date.now();
    for (let i = 0; i < 200_000; i++) enforceLimit("publicForm", `10.${(i >> 16) & 255}.${(i >> 8) & 255}.${i & 255}`, guess(i));
    expect(limiterEntries()).toBeLessThanOrEqual(MAX_KEYS_PER_KIND);
    expect(Date.now() - started).toBeLessThan(3000);
  });

  it("a flood of one kind never pushes out another kind (e.g. login limits)", () => {
    for (let i = 0; i < 10; i++) enforceLimit("login", "203.0.113.9");
    for (let i = 0; i < 50_000; i++) enforceLimit("publicForm", "x", guess(i));
    expect(() => enforceLimit("login", "203.0.113.9")).toThrow(/limit/);
  });
});

describe("bundled requests (tRPC batching)", () => {
  let server: Server;
  let base = "";
  beforeAll(async () => {
    const app = express();
    app.use("/api/trpc", createExpressMiddleware({ router: appRouter, createContext: ({ req, res }) => ({ req, res, coach: null }), maxBatchSize: MAX_BATCH_CALLS }));
    server = createServer(app);
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    base = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
  });
  afterAll(() => new Promise<void>(resolve => server.close(() => resolve())));

  const batch = (n: number) => {
    const paths = Array.from({ length: n }, () => "auth.me").join(",");
    const input = Object.fromEntries(Array.from({ length: n }, (_, i) => [i, { json: null }]));
    return fetch(`${base}/api/trpc/${paths}?batch=1&input=${encodeURIComponent(JSON.stringify(input))}`);
  };

  it(`accepts up to ${MAX_BATCH_CALLS} calls in one request, as the app sends`, async () => {
    expect((await batch(MAX_BATCH_CALLS)).status).toBe(200);
  });

  it("refuses a request carrying 100 calls", async () => {
    const res = await batch(100);
    expect(res.status).toBe(400);
  });

  it("the live server and the app use the same cap", async () => {
    const { readFileSync } = await import("node:fs");
    const path = await import("node:path");
    expect(readFileSync(path.resolve(import.meta.dirname, "_core", "index.ts"), "utf8")).toContain("maxBatchSize: MAX_BATCH_CALLS");
    expect(readFileSync(path.resolve(import.meta.dirname, "..", "client", "src", "main.tsx"), "utf8")).toContain("maxItems: MAX_BATCH_CALLS");
  });
});
