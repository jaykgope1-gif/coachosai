import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import { strFromU8, unzipSync } from "fflate";

process.env.APP_SESSION_SECRET = "test-session-secret-that-is-at-least-64-characters-long-for-tests-123456";

vi.mock("./db", async importOriginal => ({
  ...(await importOriginal<typeof import("./db")>()),
  getCoachById: vi.fn(),
  isSessionRevoked: vi.fn(async () => false),
  getExportData: vi.fn(),
  getClientRow: vi.fn(),
  createClient: vi.fn(async () => 31),
  createClients: vi.fn(async (_coachId: number, rows: unknown[]) => rows.length),
  updateClient: vi.fn(async () => undefined),
}));

const db = await import("./db");
const { buildExportFiles } = await import("./exportData");
const { registerExportRoutes } = await import("./exportRoutes");
const { createSessionToken } = await import("./_core/auth");
const { resetLimitsForTests } = await import("./limits");
const { appRouter } = await import("./routers");

const coach = { id: 7, email: "c@example.com", name: "Coach", isAdmin: false, isDemo: false, sessionsValidAfter: null, passwordHash: "x" };
const at = new Date("2026-11-10T09:30:00Z");
const data = {
  clients: [
    { id: 1, coachId: 7, name: "Marcus Reid", email: null, phone: "+447700900123", goal: "Build muscle", experienceLevel: "Intermediate", daysPerWeek: 4, equipment: "Gym", injuriesNotes: "Knee", focusLift: "Back squat", startedOn: at, isSample: false, checkInToken: "SECRET-CHECKIN-TOKEN" },
  ],
  checkIns: [
    { id: 5, clientId: 1, submittedAt: at, answers: { energy: 2, sessionsCompleted: 3, sleep: 4, pain: "=HYPERLINK(\"http://evil\")", helpRequest: "Deadlift form" }, summary: "Tired week.", flag: "attention", flagReason: "Low energy", source: "form", isRead: true },
  ],
  bodyweights: [{ id: 1, clientId: 1, loggedOn: "2026-11-09", weightKg: 82.5, createdAt: at }],
  lifts: [{ id: 2, clientId: 1, loggedOn: "2026-11-09", exercise: "Back squat", sets: 3, reps: 5, weightKg: 120, note: null, enteredBy: "coach", createdAt: at }],
  sessions: [{ id: 4, clientId: 1, performedAt: new Date(2026, 10, 11, 12), name: "Day 2 · Lower", focus: "Lower", volumeKg: 0, status: "completed", source: "coach", programDayId: "d", note: "From WhatsApp" }],
  programs: [
    { id: 9, clientId: 1, title: "Block 1", summary: "Strength", coachNotes: "Watch knee", status: "assigned", shareToken: "SECRET-SHARE-TOKEN", createdAt: at, updatedAt: at, days: [{ id: "d", day: "Day 1", focus: "Lower", exercises: [{ id: "e", name: "Back squat", sets: 3, reps: "5", notes: "" }] }] },
  ],
  notes: [{ id: 1, clientId: 1, body: "Prefers mornings", updatedAt: at }],
  actions: [{ id: 3, coachId: 7, clientId: 1, weekStart: "2026-11-09", outcome: "done", note: "Called", signals: "Low recovery", createdAt: at }],
} as never;

describe("export files", () => {
  it("has one CSV per kind of data, with the coach's rows and a README", () => {
    const files = buildExportFiles(data, at);
    expect(Object.keys(files).sort()).toEqual([
      "README.txt",
      "bodyweight-logs.csv",
      "check-ins.csv",
      "clients.csv",
      "coach-notes.csv",
      "lift-logs.csv",
      "program-exercises.csv",
      "programs.csv",
      "weekly-actions.csv",
      "workout-sessions.csv",
    ]);
    expect(files["workout-sessions.csv"]).toContain("1,Marcus Reid,2026-11-11,Day 2 · Lower,Lower,completed,d,From WhatsApp,logged by coach");
    expect(files["lift-logs.csv"]).toContain("Back squat,3,5,120,,coach");
    expect(files["clients.csv"]).toContain("1,Marcus Reid,,'+447700900123,Build muscle,Intermediate,4,Gym,Knee,Back squat,2026-11-10,no");
    expect(files["program-exercises.csv"]).toContain("9,Marcus Reid,Day 1,Lower,Back squat,3,5,");
    expect(files["weekly-actions.csv"]).toContain("1,Marcus Reid,2026-11-09,done,Called,Low recovery,2026-11-10T09:30:00.000Z");
  });

  it("leaves out private link tokens and guards against spreadsheet formulas", () => {
    const all = Object.values(buildExportFiles(data, at)).join("\n");
    expect(all).not.toContain("SECRET");
    expect(all).toContain(`"'=HYPERLINK(""http://evil"")"`);
  });
});

describe("GET /api/export", () => {
  let base = "";
  let server: ReturnType<ReturnType<typeof express>["listen"]>;
  beforeAll(async () => {
    const app = express();
    registerExportRoutes(app);
    server = app.listen(0);
    await new Promise(resolve => server.once("listening", resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => server.close());
  beforeEach(() => {
    resetLimitsForTests();
    vi.mocked(db.getCoachById).mockResolvedValue(coach as never);
    vi.mocked(db.getExportData).mockReset().mockResolvedValue(data);
  });
  const get = (cookie?: string) => fetch(`${base}/api/export`, { headers: cookie ? { cookie } : {} });

  it("needs a logged-in coach", async () => {
    const res = await get();
    expect(res.status).toBe(401);
    expect(db.getExportData).not.toHaveBeenCalled();
  });

  it("downloads a zip of that coach's data, never cached", async () => {
    const res = await get(`coachos_session=${createSessionToken(coach as never)}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/zip");
    expect(res.headers.get("content-disposition")).toMatch(/^attachment; filename="coachos-export-\d{4}-\d{2}-\d{2}\.zip"$/);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(db.getExportData).toHaveBeenCalledWith(7);
    const files = unzipSync(new Uint8Array(await res.arrayBuffer()));
    expect(Object.keys(files)).toContain("clients.csv");
    // Starts with a UTF-8 byte-order mark (so Excel reads accents), then the header.
    expect([...files["clients.csv"].slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(strFromU8(files["clients.csv"].slice(3))).toMatch(/^client id,name/);
  });

  it("is limited to 10 an hour per coach", async () => {
    const cookie = `coachos_session=${createSessionToken(coach as never)}`;
    for (let i = 0; i < 10; i++) expect((await get(cookie)).status).toBe(200);
    expect((await get(cookie)).status).toBe(429);
  });
});

describe("adding and importing clients", () => {
  const caller = () => appRouter.createCaller({ req: { headers: {}, ip: "203.0.113.9", socket: {} } as never, res: {} as never, coach: coach as never });
  const base = { name: "Alex M.", goal: "Strength", experienceLevel: "Beginner", daysPerWeek: 3, equipment: "Gym", injuriesNotes: "" };
  beforeEach(() => {
    vi.mocked(db.createClient).mockClear();
    vi.mocked(db.createClients).mockClear();
  });

  it("never needs an email or phone", async () => {
    await expect(caller().clients.create(base)).resolves.toEqual({ id: 31 });
    expect(db.createClient).toHaveBeenCalledWith(7, expect.objectContaining({ email: "", phone: null }));
  });

  it("stores a phone in international form and explains a bad one", async () => {
    await caller().clients.create({ ...base, phone: "+44 7700 900123" });
    expect(db.createClient).toHaveBeenLastCalledWith(7, expect.objectContaining({ phone: "+447700900123" }));
    await expect(caller().clients.create({ ...base, phone: "07700 900123" })).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: expect.stringMatching(/country code/),
    });
  });

  it("imports checked rows, and rejects the whole import if a row is bad", async () => {
    const rows = [
      { name: "Alex", goal: "Strength", experienceLevel: "beginner", daysPerWeek: "3" },
      { name: "Priya", goal: "Fat loss", experienceLevel: "Advanced", daysPerWeek: "4", phone: "+27 82 123 4567" },
    ];
    await expect(caller().clients.importMany({ rows })).resolves.toEqual({ added: 2 });
    expect(db.createClients).toHaveBeenCalledWith(7, [
      expect.objectContaining({ name: "Alex", experienceLevel: "Beginner", daysPerWeek: 3, phone: null, equipment: "Not specified yet" }),
      expect.objectContaining({ name: "Priya", phone: "+27821234567" }),
    ]);
    await expect(caller().clients.importMany({ rows: [...rows, { name: "X", goal: "", experienceLevel: "", daysPerWeek: "" }] })).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "Row 4: Name: at least 2 characters (a first name or initials is enough)",
    });
    expect(db.createClients).toHaveBeenCalledTimes(1);
  });

  it("allows 20 imports per coach an hour", async () => {
    const { resetLimitsForTests } = await import("./limits");
    resetLimitsForTests();
    const rows = [{ name: "Alex", goal: "Strength", experienceLevel: "Beginner", daysPerWeek: "3" }];
    for (let i = 0; i < 20; i++) await caller().clients.importMany({ rows });
    await expect(caller().clients.importMany({ rows })).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
  });
});
