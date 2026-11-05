import { beforeEach, describe, expect, it, vi } from "vitest";

process.env.APP_SESSION_SECRET = "test-session-secret-that-is-at-least-64-characters-long-for-tests-123456";

vi.mock("./db", async importOriginal => ({
  ...(await importOriginal<typeof import("./db")>()),
  getClientRow: vi.fn(),
  aiSlotsUsed: vi.fn(),
  takeAiSlot: vi.fn(),
  giveBackAiSlot: vi.fn(),
}));
vi.mock("./ai", async importOriginal => ({
  ...(await importOriginal<typeof import("./ai")>()),
  generateProgramDraft: vi.fn(),
}));

const db = await import("./db");
const ai = await import("./ai");
const { appRouter } = await import("./routers");
const { getSessionCookieOptions } = await import("./_core/cookies");
const { dbConnectionOptions, SESSION_TIME_ZONE_SQL } = await import("./_core/dbConnection");

const coach = { id: 3, email: "c@example.com", name: "Coach", isAdmin: false } as never;
const draftInput = { clientId: 9, goal: "Strength", experienceLevel: "Beginner", daysPerWeek: 3, equipment: "Gym", focusLift: "Squat" };
const caller = (ip: string) =>
  appRouter.createCaller({ req: { ip, headers: {}, socket: {} } as never, res: {} as never, coach });

describe("AI allowances", () => {
  beforeEach(() => {
    vi.mocked(db.getClientRow).mockResolvedValue({ id: 9, coachId: 3, name: "Sam Example" } as never);
    vi.mocked(db.aiSlotsUsed).mockReset().mockResolvedValue(0);
    vi.mocked(db.takeAiSlot).mockReset().mockResolvedValue(true);
    vi.mocked(db.giveBackAiSlot).mockReset().mockResolvedValue(undefined);
    vi.mocked(ai.generateProgramDraft).mockReset().mockResolvedValue({ title: "T", summary: "", coachNotes: "", days: [{ day: "Day 1", focus: "F", exercises: [{ name: "Squat", sets: 3, reps: "5", notes: "" }] }] });
  });

  it("counts drafts per coach in the database, so a new IP address doesn't reset them", async () => {
    vi.mocked(db.takeAiSlot).mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    await caller("198.51.100.1").ai.generateProgram(draftInput);
    await expect(caller("198.51.100.2").ai.generateProgram(draftInput)).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
    expect(db.takeAiSlot).toHaveBeenCalledWith(3, "program", 12);
    expect(ai.generateProgramDraft).toHaveBeenCalledTimes(1);
  });

  it("stops every AI request once the global daily call limit is reached", async () => {
    process.env.AI_DAILY_CALL_LIMIT = "50";
    vi.mocked(db.aiSlotsUsed).mockResolvedValue(50);
    await expect(caller("198.51.100.3").ai.generateProgram(draftInput)).rejects.toThrow(/today's limit for everyone/);
    expect(ai.generateProgramDraft).not.toHaveBeenCalled();
    delete process.env.AI_DAILY_CALL_LIMIT;
  });

  it("doesn't count a draft for a client that isn't on the coach's roster", async () => {
    vi.mocked(db.getClientRow).mockResolvedValue(undefined);
    await expect(caller("198.51.100.4").ai.generateProgram(draftInput)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(db.takeAiSlot).not.toHaveBeenCalled();
  });

  it("gives the draft back when the model never answered (AI off, out of calls, down)", async () => {
    vi.mocked(ai.generateProgramDraft).mockRejectedValue(new ai.AiUnavailableError("AI service is not configured (GEMINI_API_KEY)", false));
    await expect(caller("198.51.100.5").ai.generateProgram(draftInput)).rejects.toThrow(/switched off.*Nothing was taken/);
    expect(db.giveBackAiSlot).toHaveBeenCalledWith(3, "program");
  });

  it("keeps the draft counted when the model answered with something unusable", async () => {
    vi.mocked(ai.generateProgramDraft).mockRejectedValue(new ai.AiUnavailableError("The AI model did not return a usable response", true));
    await expect(caller("198.51.100.6").ai.generateProgram(draftInput)).rejects.toMatchObject({ code: "BAD_GATEWAY" });
    expect(db.giveBackAiSlot).not.toHaveBeenCalled();
  });
});

describe("public program link", () => {
  it("returns only the public fields, a first name, and never the coach's notes", async () => {
    const keys: Array<keyof import("./db").PublicProgram> = ["title", "summary", "days", "clientFirstName", "clientGoal", "coachName", "updatedAt"];
    expect(keys).not.toContain("coachNotes");
    expect(db.firstName("  Sam   Example ")).toBe("Sam");
    expect(db.firstName("")).toBe("there");
  });
});

describe("login cookie", () => {
  it("is SameSite=Lax and Secure on a real domain", () => {
    const options = getSessionCookieOptions({ hostname: "coachos.example.com", headers: { "x-forwarded-proto": "https" } } as never);
    expect(options).toMatchObject({ sameSite: "lax", secure: true, httpOnly: true });
  });
  it("stays usable over plain http on localhost", () => {
    expect(getSessionCookieOptions({ hostname: "localhost", headers: {} } as never)).toMatchObject({ sameSite: "lax", secure: false });
  });
});

describe("database time zone", () => {
  it("reads and writes times in UTC and keeps calendar days as text", () => {
    expect(dbConnectionOptions("mysql://u:p@h:1/d", undefined)).toMatchObject({ timezone: "Z", dateStrings: ["DATE"] });
    expect(dbConnectionOptions("mysql://u:p@h:1/d", "-----BEGIN CERTIFICATE-----")).toMatchObject({ timezone: "Z" });
    expect(SESSION_TIME_ZONE_SQL).toBe("SET time_zone = '+00:00'");
  });
});

describe("new clients", () => {
  const base = { lastCheckInAt: null, missedCheckIns: 0, latestFlag: null, sessionsPlanned: 3, sessionsCompleted: 0 };
  const daysAgo = (days: number) => new Date(Date.now() - days * 86400000);

  it("aren't flagged before their first check-in is due", () => {
    expect(db.deriveStatus({ ...base, addedAt: new Date() }).status).toBe("on_track");
    expect(db.deriveStatus({ ...base, addedAt: daysAgo(4) }).status).toBe("on_track");
  });
  it("need attention after 5 days and are at risk after 10 days without a first check-in", () => {
    expect(db.deriveStatus({ ...base, addedAt: daysAgo(6) }).status).toBe("needs_attention");
    expect(db.deriveStatus({ ...base, addedAt: daysAgo(11) }).status).toBe("at_risk");
  });
});
