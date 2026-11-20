import { beforeEach, describe, expect, it, vi } from "vitest";
import { PROGRAM_LIMITS, fitProgramToLimits, programSaveProblem } from "@shared/programRules";
import { CHECKIN_TEXT_MAX } from "@shared/const";

process.env.APP_SESSION_SECRET = "test-session-secret-that-is-at-least-64-characters-long-for-tests-123456";

vi.mock("./db", async importOriginal => ({
  ...(await importOriginal<typeof import("./db")>()),
  getClientRow: vi.fn(),
  saveProgram: vi.fn(),
  countClients: vi.fn(async () => 0),
  getClientByToken: vi.fn(),
  findRecentDuplicateCheckIn: vi.fn(),
  createCheckIn: vi.fn(),
}));
vi.mock("./checkInSummaries", () => ({ summarizeSavedCheckIn: vi.fn() }));

const db = await import("./db");
const { appRouter } = await import("./routers");
const { validateProgramForTests } = await import("./ai");
const { resetLimitsForTests } = await import("./limits");

const coach = { id: 3, email: "c@example.com", name: "Coach", isAdmin: false } as never;
const caller = (signedIn = true) =>
  appRouter.createCaller({ req: { ip: "198.51.100.9", headers: {}, socket: {} } as never, res: {} as never, coach: signedIn ? coach : null });

const exercise = (name = "Squat") => ({ id: "e1", name, sets: 3, reps: "5", notes: "" });

describe("saving a program", () => {
  beforeEach(() => {
    vi.mocked(db.getClientRow).mockResolvedValue({ id: 9, coachId: 3, name: "Sam Example" } as never);
    vi.mocked(db.saveProgram).mockReset().mockResolvedValue({ id: 1 } as never);
  });

  it("accepts a training day with no focus (Add training day leaves it empty)", async () => {
    await caller().programs.save({
      clientId: 9,
      title: "Plan",
      status: "draft",
      days: [{ id: "d1", day: "Day 1", focus: "", exercises: [exercise()] }],
    });
    expect(db.saveProgram).toHaveBeenCalledTimes(1);
  });

  it("still refuses a nameless exercise, with a plain message", async () => {
    await expect(
      caller().programs.save({ clientId: 9, title: "Plan", status: "draft", days: [{ id: "d1", day: "Day 1", focus: "", exercises: [exercise("")] }] })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
});

describe("AI drafts always fit what the server saves", () => {
  it("trims an over-long, over-sized model reply instead of failing later on save", () => {
    const long = "x".repeat(1000);
    const days = Array.from({ length: 9 }, (_, d) => ({
      day: d === 0 ? "" : `Day ${d + 1}`,
      focus: d === 0 ? undefined : long,
      exercises: Array.from({ length: 25 }, (_, e) => ({ name: e === 0 ? long : `Move ${e}`, sets: 99, reps: long, notes: long })),
    }));
    const program = validateProgramForTests({ title: long, summary: long, coachNotes: long, days });
    expect(program).not.toBeNull();
    const fitted = program!;
    expect(fitted.title).toHaveLength(PROGRAM_LIMITS.title);
    expect(fitted.days).toHaveLength(PROGRAM_LIMITS.days);
    expect(fitted.days[0].day).toBe("Day 1");
    expect(fitted.days[0].focus).toBe("");
    expect(fitted.days[1].focus).toHaveLength(PROGRAM_LIMITS.focus);
    for (const day of fitted.days) {
      expect(day.exercises).toHaveLength(PROGRAM_LIMITS.exercisesPerDay);
      for (const ex of day.exercises) {
        expect(ex.name.length).toBeLessThanOrEqual(PROGRAM_LIMITS.exerciseName);
        expect(ex.sets).toBe(PROGRAM_LIMITS.sets);
        expect(ex.reps.length).toBeLessThanOrEqual(PROGRAM_LIMITS.reps);
        expect(ex.notes.length).toBeLessThanOrEqual(PROGRAM_LIMITS.notes);
      }
    }
    expect(programSaveProblem(fitted)).toBeNull();
  });

  it("keeps sensible values as they are", () => {
    const draft = { title: "Upper/Lower", summary: "S", coachNotes: "N", days: [{ day: "Day 1", focus: "Lower", exercises: [{ name: "Squat", sets: 4, reps: "6-8", notes: "Brace" }] }] };
    expect(fitProgramToLimits(draft)).toEqual(draft);
  });
});

describe("programSaveProblem tells the coach exactly what to fix", () => {
  const day = (over: object = {}) => ({ day: "Day 1", focus: "", exercises: [{ name: "Squat", sets: 3, reps: "5", notes: "" }], ...over });
  it("is happy with an empty focus", () => expect(programSaveProblem({ title: "", summary: "", coachNotes: "", days: [day()] })).toBeNull());
  it("names the day and exercise that needs a name", () =>
    expect(
      programSaveProblem({ title: "", summary: "", coachNotes: "", days: [day(), day({ day: "Day 2", exercises: [{ name: "A", sets: 3, reps: "5", notes: "" }, { name: " ", sets: 3, reps: "5", notes: "" }] })] })
    ).toBe("Day 2: exercise 2 needs a name."));
  it("asks for at least one day", () => expect(programSaveProblem({ title: "", summary: "", coachNotes: "", days: [] })).toMatch(/at least one/));
  it("flags empty reps and a nameless day", () => {
    expect(programSaveProblem({ title: "", summary: "", coachNotes: "", days: [day({ exercises: [{ name: "Squat", sets: 3, reps: "", notes: "" }] })] })).toMatch(/needs reps/);
    expect(programSaveProblem({ title: "", summary: "", coachNotes: "", days: [day({ day: "" })] })).toMatch(/needs a name/);
  });
});

describe("client check-in text limit", () => {
  beforeEach(() => {
    resetLimitsForTests();
    vi.mocked(db.getClientByToken).mockResolvedValue({ id: 9, coachId: 3, name: "Sam", goal: "G", daysPerWeek: 3 } as never);
    vi.mocked(db.findRecentDuplicateCheckIn).mockResolvedValue(null);
    vi.mocked(db.createCheckIn).mockResolvedValue(1);
  });
  const submit = (pain: string) =>
    caller(false).checkIns.submit({
      token: "token-123456",
      consent: true,
      answers: { energy: 3, sessionsCompleted: 3, sleep: 3, pain, helpRequest: "" },
    });

  it("accepts an answer exactly at the limit the form enforces", async () => {
    await expect(submit("a".repeat(CHECKIN_TEXT_MAX))).resolves.toMatchObject({ saved: true });
  });
  it("refuses one character more", async () => {
    await expect(submit("a".repeat(CHECKIN_TEXT_MAX + 1))).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
});

describe("roster summary for new clients and unread flags", () => {
  const row = {
    id: 9, coachId: 3, name: "Lerato M.", email: null, goal: "5 km", experienceLevel: "Beginner", daysPerWeek: 3,
    equipment: "Home", injuriesNotes: "", focusLift: "Key lift", startWeightKg: 0, currentWeightKg: 0,
    sessionsPlanned: 3, sessionsCompleted: 0, missedCheckIns: 0, progress: [], checkInToken: "tok-abcdefgh",
    checkInRevokedAt: null, startedOn: new Date(), createdAt: new Date(), isSample: false,
  } as never;
  const agg = { lastCheckInAt: null, latestFlag: null, latestSessionsCompleted: null, unread: 0, unreadFlagged: 0, recentAnswers: [] };

  it("marks a client with no check-in as waiting, so the app shows — rather than 0%", () => {
    const summary = db.toSummary(row, agg);
    expect(summary.awaitingFirstCheckIn).toBe(true);
    expect(summary.status).toBe("on_track");
    expect(summary.checkInToken).toBe("tok-abcdefgh");
  });

  it("counts unread flagged check-ins once the client has checked in", () => {
    const summary = db.toSummary(row, { ...agg, lastCheckInAt: new Date(), latestFlag: "attention", latestSessionsCompleted: 1, unread: 2, unreadFlagged: 1 });
    expect(summary.awaitingFirstCheckIn).toBe(false);
    expect(summary.unreadFlaggedCheckIns).toBe(1);
    expect(summary.weeklyAdherence).toBe(33);
  });
});

describe("browser caching of built files", async () => {
  const { cacheControlFor } = await import("./_core/vite");
  it("keeps fingerprinted assets for a year", () => {
    expect(cacheControlFor("/app/dist/public/assets/index-BitnlYWr.js")).toBe("public, max-age=31536000, immutable");
    expect(cacheControlFor("/app/dist/public/assets/ClientCheckIn-B82ydSa0.js")).toMatch(/immutable/);
  });
  it("re-checks the page itself and the icons on every visit, so deploys show at once", () => {
    expect(cacheControlFor("/app/dist/public/index.html")).toBe("no-cache");
    expect(cacheControlFor("index.html")).toBe("no-cache");
    expect(cacheControlFor("/app/dist/public/favicon.svg")).toBe("no-cache");
    expect(cacheControlFor("/app/dist/public/og-image.png")).toBe("no-cache");
  });
});

describe("client WhatsApp numbers", () => {
  const base = { name: "Lerato M.", email: "", goal: "5 km", experienceLevel: "Beginner", daysPerWeek: 3, equipment: "Home", injuriesNotes: "" };

  it("stores what the coach typed as international digits", async () => {
    const create = vi.spyOn(db, "createClient").mockResolvedValue(42);
    await caller().clients.create({ ...base, whatsappNumber: "082 123 4567" });
    expect(create).toHaveBeenCalledWith(3, expect.objectContaining({ whatsappNumber: "27821234567" }));
    await caller().clients.create({ ...base, whatsappNumber: "" });
    expect(create).toHaveBeenLastCalledWith(3, expect.objectContaining({ whatsappNumber: null }));
    create.mockRestore();
  });

  it("refuses a number that can't be right, in plain words", async () => {
    await expect(caller().clients.create({ ...base, whatsappNumber: "call me" })).rejects.toThrow(/doesn't look right/);
  });

  it("is never part of what a client's public link returns", async () => {
    resetLimitsForTests();
    vi.mocked(db.getClientByToken).mockResolvedValue({ id: 9, coachId: 3, name: "Sam Example", goal: "G", daysPerWeek: 3, whatsappNumber: "27821234567" } as never);
    const getCoachName = vi.spyOn(db, "getCoachName").mockResolvedValue("Thandi Nkosi");
    const form = await caller(false).checkIns.form({ token: "token-123456" });
    expect(JSON.stringify(form)).not.toContain("27821234567");
    getCoachName.mockRestore();
  });
});
