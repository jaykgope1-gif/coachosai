/**
 * Runs the real SQL against a real (test) database: every query that must be
 * scoped to one coach is called with another coach's ids. The other tests
 * replace the database with stand-ins, so only this file would catch a
 * missing "coachId = ?" in a query.
 *
 * Run with `pnpm test:db`. It uses TEST_DATABASE_URL, or DATABASE_URL with
 * "_test" added to the database name, and refuses any database whose name
 * doesn't end in "_test". It creates the tables (migrations) and removes
 * everything it adds.
 */
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

function testDatabaseUrl(): string | null {
  if (process.env.RUN_DB_TESTS !== "1") return null;
  const explicit = process.env.TEST_DATABASE_URL;
  const url = new URL(explicit || process.env.DATABASE_URL || "mysql://missing/none");
  if (!explicit) url.pathname = `${url.pathname.replace(/\/$/, "")}_test`;
  if (!url.pathname.endsWith("_test")) throw new Error("Database tests only run against a database whose name ends in _test");
  return url.toString();
}

const url = testDatabaseUrl();

describe.skipIf(!url)("data isolation on a real database", () => {
  let db: typeof import("./db");
  const today = () => db && new Date().toLocaleDateString("en-CA");
  const ids = {} as Record<string, number>;
  const answers = { energy: 3, sessionsCompleted: 2, sleep: 3, pain: "", helpRequest: "" };
  let shareToken = "";

  beforeAll(async () => {
    process.env.DATABASE_URL = url!;
    const [{ drizzle }, { migrate }, mysql, path] = await Promise.all([
      import("drizzle-orm/mysql2"),
      import("drizzle-orm/mysql2/migrator"),
      import("mysql2/promise"),
      import("node:path"),
    ]);
    const connection = await mysql.createConnection(url!);
    await migrate(drizzle(connection), { migrationsFolder: path.resolve(__dirname, "..", "drizzle") });
    await connection.end();

    db = await import("./db");
    const stamp = Date.now();
    ids.coachA = (await db.createCoach({ email: `iso-a-${stamp}@example.test`, name: "Iso A", passwordHash: "x" })).id;
    ids.coachB = (await db.createCoach({ email: `iso-b-${stamp}@example.test`, name: "Iso B", passwordHash: "x" })).id;
    const client = { email: "", goal: "Strength", experienceLevel: "Beginner", daysPerWeek: 3, equipment: "Gym", injuriesNotes: "" };
    ids.clientA = await db.createClient(ids.coachA, { ...client, name: "Alice Iso" });
    ids.clientB = await db.createClient(ids.coachB, { ...client, name: "Bob Iso" });
    ids.checkInA = await db.createCheckIn({ clientId: ids.clientA, answers, summary: "s", flag: "ok", flagReason: "", source: "form" });
    ids.liftA = await db.addLift(ids.clientA, { loggedOn: today(), exercise: "Squat", sets: 3, reps: 5, weightKg: 100, note: null });
    await db.upsertBodyweight(ids.clientA, { loggedOn: today(), weightKg: 70 });
    ids.bodyweightA = (await db.listClientLogs(ids.clientA, today())).bodyweights[0].id;
    const program = await db.saveProgram({ clientId: ids.clientA, title: "P", summary: "", coachNotes: "private", status: "assigned", days: [{ id: "d", day: "Day 1", focus: "F", exercises: [{ id: "e", name: "Squat", sets: 3, reps: "5", notes: "" }] }] });
    ids.programA = program.id;
    shareToken = program.shareToken!;
    ids.photoA = await db.insertProgressPhoto({ clientId: ids.clientA, storageKey: `photos/${ids.clientA}/aaaaaaaaaaaaaaaa.jpg`, thumbKey: `photos/${ids.clientA}/aaaaaaaaaaaaaaaa-thumb.jpg`, takenOn: today(), pose: "front", width: 1, height: 1, bytes: 1, consentAt: new Date(), consentVersion: "v1" });
    await db.upsertCoachNotes(ids.clientA, "A's private notes");
  });

  afterAll(async () => {
    if (!db) return;
    for (const coachId of [ids.coachA, ids.coachB]) if (coachId) await db.deleteCoachCompletely(coachId);
    // Photo rows are queued for file removal; there are no files in this test.
    for (const photo of await db.listPhotosAwaitingDeletion(500)) await db.removePhotoRow(photo.id);
  });

  it("coach B can't read coach A's client, check-ins, programs or photos", async () => {
    expect(await db.getClientRow(ids.coachB, ids.clientA)).toBeUndefined();
    expect(await db.getClientDetail(ids.coachB, ids.clientA)).toBeNull();
    expect(await db.getCheckInById(ids.coachB, ids.checkInA)).toBeNull();
    expect(await db.listCheckIns(ids.coachB, ids.clientA)).toEqual([]);
    expect((await db.listCheckIns(ids.coachB)).some(c => c.id === ids.checkInA)).toBe(false);
    expect(await db.listProgramsForClient(ids.coachB, ids.clientA)).toEqual([]);
    expect(await db.listPhotosForCoach(ids.coachB, ids.clientA)).toEqual([]);
    expect((await db.listClients(ids.coachB)).map(c => c.id)).toEqual([ids.clientB]);
  });

  it("coach B can't change or delete coach A's data", async () => {
    await db.updateClient(ids.coachB, ids.clientA, { name: "Hacked", email: "", goal: "x", experienceLevel: "x", daysPerWeek: 1, equipment: "x", injuriesNotes: "" });
    expect(await db.rotateCheckInToken(ids.coachB, ids.clientA)).toBeNull();
    expect(await db.deleteLogAsCoach(ids.coachB, "lift", ids.liftA)).toBe(false);
    expect(await db.deleteLogAsCoach(ids.coachB, "bodyweight", ids.bodyweightA)).toBe(false);
    expect(await db.revokeProgramShare(ids.coachB, ids.programA)).toBe(false);
    expect(await db.createProgramShare(ids.coachB, ids.programA)).toBeNull();
    expect(await db.requestPhotoDeletion(ids.coachB, ids.photoA)).toBe(false);
    expect(await db.deleteClientCompletely(ids.coachB, ids.clientA)).toBe(false);
    await db.markCheckInsRead(ids.coachB, [ids.checkInA]);

    const detail = (await db.getClientDetail(ids.coachA, ids.clientA))!;
    expect(detail.name).toBe("Alice Iso");
    expect(detail.notes).toBe("A's private notes");
    expect(detail.liftLogs).toHaveLength(1);
    expect(detail.bodyweightLogs).toHaveLength(1);
    expect(detail.checkIns[0].isRead).toBe(false);
    expect(await db.listPhotosForCoach(ids.coachA, ids.clientA)).toHaveLength(1);
  });

  it("the public program link shows no coach notes, and revoking it keeps the program assigned", async () => {
    const shared = await db.getPublicProgram(shareToken);
    expect(JSON.stringify(shared)).not.toMatch(/private|Iso"|clientId/);
    expect(shared?.clientFirstName).toBe("Alice");
    expect(await db.revokeProgramShare(ids.coachA, ids.programA)).toBe(true);
    expect(await db.getPublicProgram(shareToken)).toBeNull();
    const programs = await db.listProgramsForClient(ids.coachA, ids.clientA);
    expect(programs.find(p => p.id === ids.programA)?.status).toBe("assigned");
    const fresh = await db.createProgramShare(ids.coachA, ids.programA);
    expect(await db.getPublicProgram(fresh!)).not.toBeNull();
  });

  it("stores and reads times as the real moment (UTC), whatever the server's time zone", async () => {
    const detail = (await db.getClientDetail(ids.coachA, ids.clientA))!;
    expect(Math.abs(new Date(detail.checkIns[0].submittedAt).getTime() - Date.now())).toBeLessThan(5 * 60 * 1000);
  });

  it("spots a repeated check-in and ends single sessions", async () => {
    expect(await db.findRecentDuplicateCheckIn(ids.clientA, { ...answers, pain: "  " }, 60_000)).toBe(ids.checkInA);
    expect(await db.findRecentDuplicateCheckIn(ids.clientA, { ...answers, energy: 5 }, 60_000)).toBeNull();
    const sid = `iso-session-${Date.now()}`;
    expect(await db.isSessionRevoked(sid)).toBe(false);
    await db.revokeSession(sid, new Date(Date.now() + 60_000));
    expect(await db.isSessionRevoked(sid)).toBe(true);
  });

  it("keeps each coach's 'This week' queue and actions to themselves", async () => {
    const { weekStartIso } = await import("./attention");
    const week = weekStartIso();
    expect((await db.getAttentionRoster(ids.coachB)).map(c => c.id)).toEqual([ids.clientB]);
    expect(await db.getAttentionRoster(ids.coachB, ids.clientA)).toEqual([]);
    const [alice] = await db.getAttentionRoster(ids.coachA);
    expect(alice.checkIns.map(c => c.id)).toEqual([ids.checkInA]);
    expect(alice.assignedProgramUpdatedAt).toBeInstanceOf(Date);
    expect(alice.lastLoggedOn).toBe(today());

    expect(await db.recordAttentionAction(ids.coachB, { clientId: ids.clientA, weekStart: week, outcome: "done", note: null, signals: [] })).toBeNull();
    const actionId = (await db.recordAttentionAction(ids.coachA, { clientId: ids.clientA, weekStart: week, outcome: "done", note: "Called", signals: ["Reported pain or a niggle"] }))!;
    expect(await db.listAttentionActions(ids.coachB, week)).toEqual([]);
    expect(await db.listAttentionHistory(ids.coachB, ids.clientA)).toEqual([]);
    expect(await db.deleteAttentionAction(ids.coachB, actionId)).toBe(false);
    await db.markClientCheckInsRead(ids.coachB, ids.clientA, ids.checkInA);
    expect((await db.getClientDetail(ids.coachA, ids.clientA))!.checkIns[0].isRead).toBe(false);

    expect((await db.listAttentionActions(ids.coachA, week)).map(a => a.id)).toEqual([actionId]);
    expect(await db.listAttentionHistory(ids.coachA, ids.clientA)).toMatchObject([{ id: actionId, weekStart: week, outcome: "done", note: "Called", signals: ["Reported pain or a niggle"] }]);
    await db.markClientCheckInsRead(ids.coachA, ids.clientA, ids.checkInA - 1);
    expect((await db.getClientDetail(ids.coachA, ids.clientA))!.checkIns[0].isRead).toBe(false);
    await db.markClientCheckInsRead(ids.coachA, ids.clientA, ids.checkInA);
    expect((await db.getClientDetail(ids.coachA, ids.clientA))!.checkIns[0].isRead).toBe(true);
    expect(await db.deleteAttentionAction(ids.coachA, actionId)).toBe(true);
    expect(await db.listAttentionActions(ids.coachA, week)).toEqual([]);
  });

  it("exports only the coach's own data, and imports only into their roster", async () => {
    const exportA = await db.getExportData(ids.coachA);
    const exportB = await db.getExportData(ids.coachB);
    expect(exportA.clients.map(c => c.id)).toContain(ids.clientA);
    expect(exportA.lifts.map(l => l.clientId)).toEqual([ids.clientA]);
    expect(exportA.programs.map(p => p.id)).toEqual([ids.programA]);
    const json = JSON.stringify(exportB);
    expect(exportB.clients.map(c => c.id)).not.toContain(ids.clientA);
    expect(json).not.toContain("A's private notes");
    expect(exportB.checkIns.some(c => c.clientId === ids.clientA)).toBe(false);

    const base = { goal: "Strength", experienceLevel: "Beginner", daysPerWeek: 3, equipment: "Gym", injuriesNotes: "", email: "" };
    expect(await db.createClients(ids.coachB, [{ ...base, name: "Imp One", phone: "+447700900123" }, { ...base, name: "Imp Two", phone: null }])).toBe(2);
    const roster = await db.listClients(ids.coachB);
    expect(roster.map(c => c.name)).toEqual(expect.arrayContaining(["Imp One", "Imp Two"]));
    expect((await db.listClients(ids.coachA)).some(c => c.name.startsWith("Imp "))).toBe(false);
    const imported = roster.find(c => c.name === "Imp One")!;
    expect((await db.getClientDetail(ids.coachB, imported.id))?.phone).toBe("+447700900123");
  });

  it("loads the assigned program and recent lifts for planned vs done", async () => {
    const [alice] = await db.getAttentionRoster(ids.coachA, ids.clientA);
    expect(alice.assignedProgram?.days[0].exercises[0].name).toBe("Squat");
    expect(alice.recentLifts).toEqual([{ loggedOn: today(), exercise: "Squat" }]);
    const detail = (await db.getClientDetail(ids.coachA, ids.clientA))!;
    expect(detail.plannedVsDone?.thisWeek.done).toBe(1);
  });

  it("keeps program templates to their coach", async () => {
    const template = await db.createProgramTemplate(ids.coachA, { name: "A's template", title: "T", summary: "", coachNotes: "secret plan", days: [{ id: "d", day: "Day 1", focus: "F", exercises: [{ id: "e", name: "Squat", sets: 3, reps: "5", notes: "" }] }] });
    expect(template).toMatchObject({ name: "A's template", dayCount: 1, exerciseCount: 1 });
    expect(await db.listProgramTemplates(ids.coachB)).toEqual([]);
    expect(await db.renameProgramTemplate(ids.coachB, template.id, "Hacked")).toBe(false);
    expect(await db.deleteProgramTemplate(ids.coachB, template.id)).toBe(false);
    expect(await db.getProgramForCoach(ids.coachB, ids.programA)).toBeNull();
    expect((await db.getProgramForCoach(ids.coachA, ids.programA))?.id).toBe(ids.programA);
    expect(await db.renameProgramTemplate(ids.coachA, template.id, "Renamed")).toBe(true);
    expect((await db.listProgramTemplates(ids.coachA)).map(t => t.name)).toEqual(["Renamed"]);
    expect(await db.countProgramTemplates(ids.coachA)).toBe(1);
    expect(await db.deleteProgramTemplate(ids.coachA, template.id)).toBe(true);
    expect(await db.listProgramTemplates(ids.coachA)).toEqual([]);
  });

  it("lets the coach log for their client, never for another coach's, and the client can't change coach entries", async () => {
    const day = today();
    expect(await db.saveLiftAsCoach(ids.coachB, ids.clientA, null, { loggedOn: day, exercise: "Bench", sets: 1, reps: 1, weightKg: 1, note: null })).toBeNull();
    expect(await db.upsertBodyweightAsCoach(ids.coachB, ids.clientA, { loggedOn: day, weightKg: 99 })).toBe(false);
    expect(await db.saveSessionAsCoach(ids.coachB, ids.clientA, null, { performedOn: day, name: "X", focus: "", status: "completed", programDayId: null, note: null })).toBeNull();

    const liftId = (await db.saveLiftAsCoach(ids.coachA, ids.clientA, null, { loggedOn: day, exercise: "Bench", sets: 3, reps: 5, weightKg: 60, note: "WhatsApp" }))!;
    // The client's link can't edit or delete it.
    expect(await db.updateClientLift(ids.clientA, liftId, { loggedOn: day, exercise: "Bench", sets: 3, reps: 5, weightKg: 200, note: null })).toBe(false);
    expect(await db.deleteClientLog(ids.clientA, "lift", liftId)).toBe(false);
    // Coach B can't edit it; coach A can, but not the client's own entry.
    expect(await db.saveLiftAsCoach(ids.coachB, ids.clientA, liftId, { loggedOn: day, exercise: "Bench", sets: 3, reps: 5, weightKg: 1, note: null })).toBeNull();
    expect(await db.saveLiftAsCoach(ids.coachA, ids.clientA, liftId, { loggedOn: day, exercise: "Bench", sets: 3, reps: 5, weightKg: 62.5, note: null })).toBe(liftId);
    expect(await db.saveLiftAsCoach(ids.coachA, ids.clientA, ids.liftA, { loggedOn: day, exercise: "Squat", sets: 3, reps: 5, weightKg: 1, note: null })).toBeNull();

    const sessionId = (await db.saveSessionAsCoach(ids.coachA, ids.clientA, null, { performedOn: day, name: "Day 1", focus: "F", status: "completed", programDayId: "d", note: null }))!;
    const detail = (await db.getClientDetail(ids.coachA, ids.clientA))!;
    const lift = detail.liftLogs.find(entry => entry.id === liftId)!;
    expect(lift).toMatchObject({ weightKg: 62.5, enteredBy: "coach", editable: false });
    expect(detail.sessions.find(session => session.id === sessionId)).toMatchObject({ source: "coach", programDayId: "d" });
    expect(new Date(detail.sessions.find(session => session.id === sessionId)!.performedAt).toLocaleDateString("en-CA")).toBe(day);
    expect(await db.deleteSessionAsCoach(ids.coachB, sessionId)).toBe(false);
    expect(await db.deleteSessionAsCoach(ids.coachA, sessionId)).toBe(true);
    expect(await db.deleteLogAsCoach(ids.coachA, "lift", liftId)).toBe(true);
  });

  it("keeps each coach's check-in form to themselves", async () => {
    const { DEFAULT_QUESTIONS } = await import("@shared/checkInForm");
    expect(await db.getCheckInQuestions(ids.coachA)).toEqual({ questions: DEFAULT_QUESTIONS, isDefault: true });
    const mine = [DEFAULT_QUESTIONS[0], { id: "q-steps", type: "yesno" as const, label: "Steps?", hint: "", required: true, role: null }];
    await db.saveCheckInQuestions(ids.coachA, mine);
    await db.saveCheckInQuestions(ids.coachA, mine);
    expect(await db.getCheckInQuestions(ids.coachA)).toEqual({ questions: mine, isDefault: false });
    expect((await db.getCheckInQuestions(ids.coachB)).isDefault).toBe(true);
    await db.resetCheckInQuestions(ids.coachB);
    expect((await db.getCheckInQuestions(ids.coachA)).isDefault).toBe(false);
    await db.resetCheckInQuestions(ids.coachA);
    expect((await db.getCheckInQuestions(ids.coachA)).isDefault).toBe(true);
  });

  it("reset links work once, within their time, and asking again replaces the older link", async () => {
    await db.createPasswordReset(ids.coachA, "a".repeat(64), new Date(Date.now() + 60_000));
    await db.createPasswordReset(ids.coachA, "b".repeat(64), new Date(Date.now() + 60_000));
    expect(await db.consumePasswordReset("a".repeat(64))).toBeNull();
    expect(await db.consumePasswordReset("b".repeat(64))).toBe(ids.coachA);
    expect(await db.consumePasswordReset("b".repeat(64))).toBeNull();
    await db.createPasswordReset(ids.coachB, "c".repeat(64), new Date(Date.now() - 1000));
    expect(await db.consumePasswordReset("c".repeat(64))).toBeNull();
    expect(await db.consumePasswordReset("d".repeat(64))).toBeNull();
  });

  it("'Start fresh' removes only this coach's sample template, never their own or another coach's", async () => {
    const day = [{ id: "d", day: "Day 1", focus: "F", exercises: [{ id: "e", name: "Squat", sets: 3, reps: "5", notes: "" }] }];
    const mine = await db.createProgramTemplate(ids.coachA, { name: "Mine", title: "T", summary: "", coachNotes: "", days: day });
    const { getDb } = db;
    const { programTemplates } = await import("../drizzle/schema");
    await (await getDb())!.insert(programTemplates).values([
      { coachId: ids.coachA, name: "Sample A", title: "T", summary: "", coachNotes: "", days: day, isSample: true },
      { coachId: ids.coachB, name: "Sample B", title: "T", summary: "", coachNotes: "", days: day, isSample: true },
    ]);
    await db.deleteSampleClients(ids.coachA);
    expect((await db.listProgramTemplates(ids.coachA)).map(t => t.name)).toEqual(["Mine"]);
    expect((await db.listProgramTemplates(ids.coachB)).map(t => [t.name, t.isSample])).toEqual([["Sample B", true]]);
    await db.deleteProgramTemplate(ids.coachA, mine.id);
  });

  it("stores a beta sign-up once, lower-cased, and removes it on request", async () => {
    const email = `Join-${Date.now()}@Example.test`;
    await db.addBetaSignup({ email, name: "Sam", consentVersion: "v1" });
    await db.addBetaSignup({ email: email.toLowerCase(), name: "Other", consentVersion: "v2" });
    const mine = (await db.listBetaSignups()).filter(row => row.email === email.toLowerCase());
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ name: "Sam", consentVersion: "v1" });
    expect(await db.deleteBetaSignup(mine[0].id)).toBe(true);
    expect(await db.deleteBetaSignup(mine[0].id)).toBe(false);
  });

  it("keeps each coach's logo to their own client pages", async () => {
    await db.saveCoachLogo(ids.coachA, Buffer.from("logo-A"));
    await db.saveCoachLogo(ids.coachA, Buffer.from("logo-A2"));
    expect((await db.getCoachLogo(ids.coachA))?.toString()).toBe("logo-A2");
    expect(await db.getCoachLogo(ids.coachB)).toBeNull();
    await db.deleteCoachLogo(ids.coachB);
    expect((await db.getCoachLogo(ids.coachA))?.toString()).toBe("logo-A2");
    expect((await db.getPublicProgram((await db.createProgramShare(ids.coachA, ids.programA))!))?.coachLogo).toBe(`data:image/webp;base64,${Buffer.from("logo-A2").toString("base64")}`);
    await db.deleteCoachLogo(ids.coachA);
    expect(await db.getCoachLogo(ids.coachA)).toBeNull();
  });

  it("counts AI requests per coach, separately for each coach", async () => {
    expect(await db.addCoachAiRequest(ids.coachB, "program")).toBe(1);
    expect(await db.addCoachAiRequest(ids.coachB, "program")).toBe(2);
    expect(await db.addCoachAiRequest(ids.coachA, "program")).toBe(1);
  });
});
