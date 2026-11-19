import { beforeEach, describe, expect, it, vi } from "vitest";

process.env.APP_SESSION_SECRET = "test-session-secret-that-is-at-least-64-characters-long-for-tests-123456";

vi.mock("./db", async importOriginal => ({
  ...(await importOriginal<typeof import("./db")>()),
  getClientByToken: vi.fn(),
  getCoachName: vi.fn(),
  listClientLogs: vi.fn(),
  getClientProgress: vi.fn(async () => ({ checkInStreakWeeks: 0, checkInsTotal: 0, trainingDaysLast30: 0, personalBests: [], bodyweight: null })),
  getAssignedProgramExercises: vi.fn(),
  countClientEntriesToday: vi.fn(),
  upsertBodyweight: vi.fn(),
  addLift: vi.fn(),
  updateClientLift: vi.fn(),
  deleteClientLog: vi.fn(),
  deleteLogAsCoach: vi.fn(),
}));

const db = await import("./db");
const { appRouter } = await import("./routers");
const { resetLimitsForTests } = await import("./limits");
const { todayIso } = await import("./logs");

const client = { id: 5, coachId: 1, name: "Sam Example", focusLift: "Back squat" };
const token = "token-abcdefgh";

function caller(coach: { id: number } | null = null) {
  return appRouter.createCaller({
    req: { ip: "203.0.113.1", headers: {}, socket: {} } as never,
    res: {} as never,
    coach: coach as never,
  });
}

const lift = () => ({ loggedOn: todayIso(), exercise: "Back squat", sets: 3, reps: 5, weightKg: 100 });

describe("client logging link", () => {
  beforeEach(() => {
    resetLimitsForTests();
    vi.mocked(db.getClientByToken).mockReset().mockResolvedValue(client as never);
    vi.mocked(db.getCoachName).mockResolvedValue("Coach Alex");
    vi.mocked(db.listClientLogs).mockResolvedValue({ bodyweights: [], lifts: [] });
    vi.mocked(db.getAssignedProgramExercises).mockResolvedValue(["Bench press", "back squat"]);
    vi.mocked(db.countClientEntriesToday).mockReset().mockResolvedValue(0);
    vi.mocked(db.upsertBodyweight).mockReset().mockResolvedValue(undefined);
    vi.mocked(db.addLift).mockReset().mockResolvedValue(9);
    vi.mocked(db.updateClientLift).mockReset();
    vi.mocked(db.deleteClientLog).mockReset();
  });

  it("shows only the first name, coach name and that client's own logs", async () => {
    const view = await caller().clientLogs.view({ token });
    expect(view.firstName).toBe("Sam");
    expect(view.coachName).toBe("Coach Alex");
    expect(view.suggestions).toEqual(["Back squat", "Bench press"]);
    expect(Object.keys(view).sort()).toEqual(["bodyweights", "coachName", "firstName", "lifts", "photos", "progress", "suggestions", "today"]);
    // The client's own progress only: no coach notes, check-in answers or other clients.
    expect(Object.keys(view.progress).sort()).toEqual(["bodyweight", "checkInStreakWeeks", "checkInsTotal", "personalBests", "trainingDaysLast30"]);
    expect(db.getClientProgress).toHaveBeenCalledWith(5);
    // Only a count about photos, never the photos themselves.
    expect(Object.keys(view.photos).sort()).toEqual(["count", "enabled", "max"]);
    expect(db.listClientLogs).toHaveBeenCalledWith(5, expect.any(String));
  });

  it("refuses a revoked or unknown link", async () => {
    vi.mocked(db.getClientByToken).mockResolvedValue(undefined);
    await expect(caller().clientLogs.view({ token })).rejects.toThrow(/no longer active/);
    await expect(caller().clientLogs.logLift({ token, entry: lift() })).rejects.toThrow(/no longer active/);
  });

  it("saves valid entries against the link's own client", async () => {
    await caller().clientLogs.logBodyweight({ token, entry: { loggedOn: todayIso(), weightKg: 81.24 } });
    expect(db.upsertBodyweight).toHaveBeenCalledWith(5, { loggedOn: todayIso(), weightKg: 81.2 });
    expect(await caller().clientLogs.logLift({ token, entry: lift() })).toEqual({ id: 9 });
  });

  it("rejects bad input with a plain-English message and saves nothing", async () => {
    await expect(
      caller().clientLogs.logBodyweight({ token, entry: { loggedOn: todayIso(), weightKg: -80 } })
    ).rejects.toThrow("Bodyweight must be between 25 and 300 kg.");
    await expect(
      caller().clientLogs.logLift({ token, entry: { ...lift(), note: "call me on 082 555 1234" } })
    ).rejects.toThrow(/no phone numbers/);
    expect(db.upsertBodyweight).not.toHaveBeenCalled();
    expect(db.addLift).not.toHaveBeenCalled();
  });

  it("won't change an entry that is locked or belongs to someone else", async () => {
    vi.mocked(db.updateClientLift).mockResolvedValue(false);
    vi.mocked(db.deleteClientLog).mockResolvedValue(false);
    await expect(caller().clientLogs.updateLift({ token, id: 77, entry: lift() })).rejects.toThrow(/24 hours/);
    await expect(caller().clientLogs.deleteEntry({ token, kind: "lift", id: 77 })).rejects.toThrow(/24 hours/);
    expect(db.updateClientLift).toHaveBeenCalledWith(5, 77, expect.anything());
    expect(db.deleteClientLog).toHaveBeenCalledWith(5, "lift", 77);
  });

  it("blocks another coach's logged-in session from using the link", async () => {
    await expect(caller({ id: 2 }).clientLogs.view({ token })).rejects.toThrow(/not available/);
  });

  it("lets a coach delete only entries of their own clients", async () => {
    vi.mocked(db.deleteLogAsCoach).mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    expect(await caller({ id: 1 }).clients.deleteLog({ kind: "lift", id: 3 })).toEqual({ deleted: true });
    await expect(caller({ id: 2 }).clients.deleteLog({ kind: "lift", id: 3 })).rejects.toThrow(/not on your roster/);
    expect(db.deleteLogAsCoach).toHaveBeenNthCalledWith(2, 2, "lift", 3);
    await expect(caller().clients.deleteLog({ kind: "lift", id: 3 })).rejects.toThrow(/log in/i);
  });

  it("stops at the daily cap and at 60 saves per hour per link", async () => {
    vi.mocked(db.countClientEntriesToday).mockResolvedValue(200);
    await expect(caller().clientLogs.logLift({ token, entry: lift() })).rejects.toThrow(/most entries/);

    vi.mocked(db.countClientEntriesToday).mockResolvedValue(0);
    resetLimitsForTests();
    for (let i = 0; i < 60; i++) await caller().clientLogs.logLift({ token, entry: lift() });
    await expect(caller().clientLogs.logLift({ token, entry: lift() })).rejects.toThrow(/reached the limit for now/);
  });
});
