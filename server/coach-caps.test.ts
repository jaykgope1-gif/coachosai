import { beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_CLIENTS_PER_COACH, MAX_PROGRAM_SAVES_PER_DAY } from "@shared/const";

process.env.APP_SESSION_SECRET = "test-session-secret-that-is-at-least-64-characters-long-for-tests-123456";

vi.mock("./db", async importOriginal => ({
  ...(await importOriginal<typeof import("./db")>()),
  countClients: vi.fn(),
  createClient: vi.fn(async () => 99),
  getClientRow: vi.fn(async () => ({ id: 5, coachId: 4 })),
  saveProgram: vi.fn(async () => ({ id: 1 })),
}));

const db = await import("./db");
const { appRouter } = await import("./routers");
const { resetLimitsForTests } = await import("./limits");

const as = (id: number) => appRouter.createCaller({ req: { ip: "198.51.100.60", headers: {}, socket: {} } as never, res: {} as never, coach: { id, isAdmin: false } as never });
const client = { name: "New Client", email: "", goal: "Strength", experienceLevel: "Beginner", daysPerWeek: 3, equipment: "Gym", injuriesNotes: "" };
const program = { clientId: 5, title: "Plan", days: [{ id: "d", day: "Day 1", focus: "Legs", exercises: [{ id: "e", name: "Squat", sets: 3, reps: "5", notes: "" }] }], status: "draft" as const };

beforeEach(() => {
  resetLimitsForTests();
  vi.mocked(db.createClient).mockClear();
  vi.mocked(db.saveProgram).mockClear();
});

describe("one coach can't fill the database (pen test #6)", () => {
  it(`stops at ${MAX_CLIENTS_PER_COACH} real clients (sample clients don't count)`, async () => {
    vi.mocked(db.countClients).mockResolvedValue(MAX_CLIENTS_PER_COACH - 1);
    await expect(as(4).clients.create(client)).resolves.toEqual({ id: 99 });
    expect(db.countClients).toHaveBeenCalledWith(4, { realOnly: true });
    vi.mocked(db.countClients).mockResolvedValue(MAX_CLIENTS_PER_COACH);
    await expect(as(4).clients.create(client)).rejects.toMatchObject({ code: "FORBIDDEN", message: expect.stringContaining(`${MAX_CLIENTS_PER_COACH} clients`) });
    expect(db.createClient).toHaveBeenCalledTimes(1);
  });

  it(`allows ${MAX_PROGRAM_SAVES_PER_DAY} program saves a day per coach, not per client`, async () => {
    for (let i = 0; i < MAX_PROGRAM_SAVES_PER_DAY; i++) await as(4).programs.save(program);
    await expect(as(4).programs.save({ ...program, clientId: 6 })).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
    expect(db.saveProgram).toHaveBeenCalledTimes(MAX_PROGRAM_SAVES_PER_DAY);
    // Another coach is unaffected.
    await expect(as(8).programs.save(program)).resolves.toEqual({ id: 1 });
  });
});
