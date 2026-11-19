import { beforeEach, describe, expect, it, vi } from "vitest";

process.env.APP_SESSION_SECRET = "test-session-secret-that-is-at-least-64-characters-long-for-tests-123456";

vi.mock("./db", async importOriginal => ({
  ...(await importOriginal<typeof import("./db")>()),
  getCoachById: vi.fn(),
  deleteCoachCompletely: vi.fn(async () => ({ clients: 4 })),
}));
vi.mock("./photoService", async importOriginal => ({
  ...(await importOriginal<typeof import("./photoService")>()),
  processPhotoDeletions: vi.fn(async () => undefined),
}));

const db = await import("./db");
const { appRouter } = await import("./routers");

const founder = { id: 1, email: "founder@example.test", name: "Founder", isAdmin: true } as never;
const coach = { id: 2, email: "coach@example.test", name: "Coach", isAdmin: false } as never;
const as = (who: unknown) => appRouter.createCaller({ req: { ip: "198.51.100.60", headers: {}, socket: {} } as never, res: {} as never, coach: who as never });

beforeEach(() => {
  vi.mocked(db.getCoachById).mockReset().mockResolvedValue({ id: 7, email: "Test.Coach@example.test", name: "Test Coach", isDemo: false } as never);
  vi.mocked(db.deleteCoachCompletely).mockClear();
});

describe("admin: delete a coach account", () => {
  it("deletes another coach and all their data once the founder types their email (any case)", async () => {
    await expect(as(founder).admin.coaches.delete({ coachId: 7, confirmEmail: " test.coach@EXAMPLE.test " })).resolves.toEqual({ deleted: true, clients: 4 });
    expect(db.deleteCoachCompletely).toHaveBeenCalledWith(7);
  });

  it("refuses a wrong or missing email", async () => {
    await expect(as(founder).admin.coaches.delete({ coachId: 7, confirmEmail: "someone@else.test" })).rejects.toThrow(/Type Test.Coach@example.test exactly/);
    await expect(as(founder).admin.coaches.delete({ coachId: 7, confirmEmail: "" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(db.deleteCoachCompletely).not.toHaveBeenCalled();
  });

  it("won't delete the founder's own account from here", async () => {
    vi.mocked(db.getCoachById).mockResolvedValue({ id: 1, email: "founder@example.test", name: "Founder" } as never);
    await expect(as(founder).admin.coaches.delete({ coachId: 1, confirmEmail: "founder@example.test" })).rejects.toThrow(/Account settings/);
    expect(db.deleteCoachCompletely).not.toHaveBeenCalled();
  });

  it("is admin-only, checked on the server", async () => {
    await expect(as(coach).admin.coaches.delete({ coachId: 7, confirmEmail: "test.coach@example.test" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(as(null).admin.coaches.delete({ coachId: 7, confirmEmail: "test.coach@example.test" })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect(db.deleteCoachCompletely).not.toHaveBeenCalled();
  });

  it("says so when the account doesn't exist", async () => {
    vi.mocked(db.getCoachById).mockResolvedValue(undefined);
    await expect(as(founder).admin.coaches.delete({ coachId: 99, confirmEmail: "x@y.test" })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
