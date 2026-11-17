import { beforeEach, describe, expect, it, vi } from "vitest";

process.env.APP_SESSION_SECRET = "test-session-secret-that-is-at-least-64-characters-long-for-tests-123456";

vi.mock("./db", async importOriginal => ({
  ...(await importOriginal<typeof import("./db")>()),
  countProgramTemplates: vi.fn(async () => 0),
  createProgramTemplate: vi.fn(async (_coachId: number, input: { name: string }) => ({ id: 5, ...input })),
  getProgramForCoach: vi.fn(),
  renameProgramTemplate: vi.fn(async () => true),
  deleteProgramTemplate: vi.fn(async () => true),
  listProgramTemplates: vi.fn(async () => []),
  getClientRow: vi.fn(),
  getAssignedProgramDayIds: vi.fn(async () => ["d1", "d2"]),
  saveSessionAsCoach: vi.fn(async () => 40),
  saveLiftAsCoach: vi.fn(async () => 41),
  upsertBodyweightAsCoach: vi.fn(async () => true),
  deleteSessionAsCoach: vi.fn(async () => true),
}));

const db = await import("./db");
const { appRouter } = await import("./routers");

const coach = { id: 7, email: "c@example.com", name: "Coach", isAdmin: false, isDemo: false, sessionsValidAfter: null, passwordHash: "x" };
const caller = () => appRouter.createCaller({ req: { headers: {}, ip: "203.0.113.9", socket: {} } as never, res: {} as never, coach: coach as never });
const days = [{ id: "d1", day: "Day 1", focus: "Upper", exercises: [{ id: "e1", name: "Bench press", sets: 3, reps: "8", notes: "" }] }];

describe("program templates", () => {
  beforeEach(() => {
    vi.mocked(db.createProgramTemplate).mockClear();
    vi.mocked(db.countProgramTemplates).mockResolvedValue(0);
  });

  it("saves the program in the editor as a template, without any AI call", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    await caller().templates.save({ name: "  Upper/lower 4-day ", title: "Block 1", summary: "", coachNotes: "", days });
    expect(db.createProgramTemplate).toHaveBeenCalledWith(7, { name: "Upper/lower 4-day", title: "Block 1", summary: "", coachNotes: "", days });
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it("saves one of the coach's saved programs as a template, and refuses someone else's", async () => {
    vi.mocked(db.getProgramForCoach).mockResolvedValueOnce({ id: 9, title: "Block 2", summary: "S", coachNotes: "N", days } as never);
    await caller().templates.save({ name: "From Priya", programId: 9 });
    expect(db.getProgramForCoach).toHaveBeenCalledWith(7, 9);
    expect(db.createProgramTemplate).toHaveBeenCalledWith(7, { name: "From Priya", title: "Block 2", summary: "S", coachNotes: "N", days });
    vi.mocked(db.getProgramForCoach).mockResolvedValueOnce(null);
    await expect(caller().templates.save({ name: "Theirs", programId: 10 })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("needs a name and caps how many a coach keeps", async () => {
    await expect(caller().templates.save({ name: "  ", title: "T", days })).rejects.toMatchObject({ code: "BAD_REQUEST", message: expect.stringMatching(/name/) });
    vi.mocked(db.countProgramTemplates).mockResolvedValue(50);
    await expect(caller().templates.save({ name: "One more", title: "T", days })).rejects.toMatchObject({ message: expect.stringMatching(/up to 50 templates/) });
  });

  it("renames and deletes only the coach's own templates", async () => {
    await caller().templates.rename({ id: 5, name: "Renamed" });
    expect(db.renameProgramTemplate).toHaveBeenCalledWith(7, 5, "Renamed");
    await caller().templates.delete({ id: 5 });
    expect(db.deleteProgramTemplate).toHaveBeenCalledWith(7, 5);
    vi.mocked(db.renameProgramTemplate).mockResolvedValueOnce(false);
    await expect(caller().templates.rename({ id: 6, name: "x" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    vi.mocked(db.deleteProgramTemplate).mockResolvedValueOnce(false);
    await expect(caller().templates.delete({ id: 6 })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("coach logs for a client", () => {
  const today = new Date().toLocaleDateString("en-CA");
  beforeEach(() => {
    vi.mocked(db.getClientRow).mockImplementation(async (_coachId, clientId) => (clientId === 3 ? ({ id: 3 } as never) : undefined));
  });

  it("records a weigh-in and a lift with the same checks as the client's own log", async () => {
    await caller().coachLogs.saveBodyweight({ clientId: 3, entry: { loggedOn: today, weightKg: 81.26 } });
    expect(db.upsertBodyweightAsCoach).toHaveBeenCalledWith(7, 3, { loggedOn: today, weightKg: 81.3 });
    await expect(caller().coachLogs.saveBodyweight({ clientId: 3, entry: { loggedOn: today, weightKg: 900 } })).rejects.toMatchObject({ message: "Bodyweight must be between 25 and 300 kg." });
    await caller().coachLogs.saveLift({ clientId: 3, id: null, entry: { loggedOn: today, exercise: "Back squat", sets: 3, reps: 5, weightKg: 100 } });
    expect(db.saveLiftAsCoach).toHaveBeenCalledWith(7, 3, null, expect.objectContaining({ exercise: "Back squat", weightKg: 100 }));
    vi.mocked(db.saveLiftAsCoach).mockResolvedValueOnce(null);
    await expect(caller().coachLogs.saveLift({ clientId: 3, id: 99, entry: { loggedOn: today, exercise: "Back squat", sets: 3, reps: 5, weightKg: 100 } })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("logs a session against a real program day only", async () => {
    await caller().coachLogs.saveSession({ clientId: 3, id: null, entry: { performedOn: today, name: "Day 2 · Lower", status: "completed", programDayId: "d2", note: " from WhatsApp " } });
    expect(db.saveSessionAsCoach).toHaveBeenCalledWith(7, 3, null, { performedOn: today, name: "Day 2 · Lower", focus: "", status: "completed", programDayId: "d2", note: "from WhatsApp" });
    await expect(caller().coachLogs.saveSession({ clientId: 3, id: null, entry: { performedOn: today, name: "X", status: "completed", programDayId: "gone" } })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(caller().coachLogs.saveSession({ clientId: 4, id: null, entry: { performedOn: today, name: "X", status: "missed" } })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(caller().coachLogs.saveSession({ clientId: 3, id: null, entry: { performedOn: "2001-01-01", name: "X", status: "missed" } })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
});
