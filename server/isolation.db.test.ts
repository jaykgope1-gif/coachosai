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

  it("roster counts unread flagged check-ins per coach and marks clients still waiting for a first check-in", async () => {
    const flagged = await db.createCheckIn({ clientId: ids.clientA, answers: { ...answers, energy: 1 }, summary: "s", flag: "attention", flagReason: "Low energy", source: "form" });
    const [alice] = await db.listClients(ids.coachA);
    expect(alice.unreadFlaggedCheckIns).toBe(1);
    expect(alice.awaitingFirstCheckIn).toBe(false);
    const [bob] = await db.listClients(ids.coachB);
    expect(bob.unreadFlaggedCheckIns).toBe(0);
    expect(bob.awaitingFirstCheckIn).toBe(true);
    await db.markCheckInsRead(ids.coachA, [flagged]);
    expect((await db.listClients(ids.coachA))[0].unreadFlaggedCheckIns).toBe(0);
  });

  it("keeps a client's WhatsApp number private to their coach; edits that leave it out don't wipe it", async () => {
    const client = { email: "", goal: "Run", experienceLevel: "Beginner", daysPerWeek: 3, equipment: "None", injuriesNotes: "" };
    const id = await db.createClient(ids.coachA, { ...client, name: "Wa Test", whatsappNumber: "27821234567" });
    expect((await db.getClientDetail(ids.coachA, id))!.whatsappNumber).toBe("27821234567");
    await db.updateClient(ids.coachA, id, { ...client, name: "Wa Test", goal: "Run 5 km" });
    expect((await db.getClientDetail(ids.coachA, id))!.whatsappNumber).toBe("27821234567");
    await db.updateClient(ids.coachB, id, { ...client, name: "Wa Test", whatsappNumber: "447700900123" });
    expect((await db.getClientDetail(ids.coachA, id))!.whatsappNumber).toBe("27821234567");
    await db.updateClient(ids.coachA, id, { ...client, name: "Wa Test", whatsappNumber: null });
    expect((await db.getClientDetail(ids.coachA, id))!.whatsappNumber).toBeNull();
    await db.deleteClientCompletely(ids.coachA, id);
  });

  it("saves a program day with no focus (as Add training day leaves it)", async () => {
    const saved = await db.saveProgram({ clientId: ids.clientA, title: "No focus", summary: "", coachNotes: "", status: "draft", days: [{ id: "d", day: "Day 1", focus: "", exercises: [{ id: "e", name: "Row", sets: 3, reps: "10", notes: "" }] }] });
    expect(saved.days[0].focus).toBe("");
  });

  it("counts AI requests per coach, separately for each coach", async () => {
    expect(await db.addCoachAiRequest(ids.coachB, "program")).toBe(1);
    expect(await db.addCoachAiRequest(ids.coachB, "program")).toBe(2);
    expect(await db.addCoachAiRequest(ids.coachA, "program")).toBe(1);
  });

  it("weekly value counts only the coach's own clients and activity", async () => {
    // Coach A, from the tests above: 2 check-ins (1 flagged), 2 programs (1 assigned), 2 log entries, 1 AI draft.
    expect(await db.weeklyValue(ids.coachA)).toMatchObject({
      checkIns: 2,
      summarised: 2,
      flagged: 1,
      programsSaved: 2,
      programsAssigned: 1,
      logEntries: 2,
      activeClients: 1,
      realClients: 1,
      aiProgramDrafts: 1,
    });
    // Coach B has a client but no activity, and 2 AI drafts of their own.
    expect(await db.weeklyValue(ids.coachB)).toMatchObject({ checkIns: 0, programsSaved: 0, logEntries: 0, activeClients: 0, realClients: 1, aiProgramDrafts: 2 });
    // Nothing from more than a week ago.
    const later = new Date(Date.now() + 8 * 24 * 60 * 60 * 1000);
    expect(await db.weeklyValue(ids.coachA, later)).toMatchObject({ checkIns: 0, programsSaved: 0, logEntries: 0, activeClients: 0 });
  });

  it("builds a client's own progress from their rows only", async () => {
    const progress = await db.getClientProgress(ids.clientA);
    expect(progress.checkInStreakWeeks).toBe(1);
    expect(progress.checkInsTotal).toBe(2);
    expect(progress.personalBests).toEqual([{ exercise: "Squat", weightKg: 100, reps: 5, loggedOn: today() }]);
    expect(progress.bodyweight).toEqual({ latestKg: 70, changeKg: null, sinceDay: null });
    expect(progress.trainingDaysLast30).toBe(1);
    expect(await db.getClientProgress(ids.clientB)).toEqual({ checkInStreakWeeks: 0, checkInsTotal: 0, trainingDaysLast30: 0, personalBests: [], bodyweight: null });
    expect(await db.checkInStreak(ids.clientA)).toBe(1);
  });

  it("two programs assigned at the same moment leave exactly one assigned", async () => {
    const program = (title: string) => ({ clientId: ids.clientB, title, summary: "", coachNotes: "", status: "assigned" as const, days: [{ id: "d", day: "Day 1", focus: "", exercises: [{ id: "e", name: "Row", sets: 3, reps: "10", notes: "" }] }] });
    await Promise.all([db.saveProgram(program("A")), db.saveProgram(program("B")), db.saveProgram(program("C"))]);
    const assigned = (await db.listProgramsForClient(ids.coachB, ids.clientB)).filter(p => p.status === "assigned");
    expect(assigned).toHaveLength(1);
  });

  it("admin coach list shows how many clients each coach has", async () => {
    const list = await db.listCoachesForAdmin();
    expect(list.find(c => c.id === ids.coachA)?.clientCount).toBe(1);
    expect(list.find(c => c.id === ids.coachB)?.clientCount).toBe(1);
    expect(list.every(c => !("passwordHash" in c))).toBe(true);
  });

  it("beta activity counts each coach's real-client activity and reads their survey answer", async () => {
    await db.createFeedback({ coachId: ids.coachB, page: "survey:pricing-v1", message: "How disappointed if CoachOS went away: Somewhat disappointed\nWould pay R299 a month: Maybe\nWhat would make it a yes: Payments", rating: null, device: "test" });
    expect(await db.hasAnsweredSurvey(ids.coachB, "survey:pricing-v1")).toBe(true);
    expect(await db.hasAnsweredSurvey(ids.coachA, "survey:pricing-v1")).toBe(false);
    const all = await db.coachActivity();
    const a = all.find(c => c.coachId === ids.coachA)!;
    const b = all.find(c => c.coachId === ids.coachB)!;
    expect(a).toMatchObject({ clients: 1, checkInsTotal: 2, checkInsLast7: 2, status: "active", survey: null });
    expect(a.programsLast7).toBeGreaterThanOrEqual(2);
    expect(a.aiRequestsLast7).toBe(1);
    expect(b).toMatchObject({ clients: 1, checkInsTotal: 0, status: "not_started", survey: { disappointment: "Somewhat disappointed", wouldPay: "Maybe", whatWouldMakeItYes: "Payments" } });
    expect(JSON.stringify(all)).not.toMatch(/Alice|Bob|passwordHash/);
  });

  it("keeps one access request per email, and deletes it with the coach's account", async () => {
    const stamp = Date.now();
    const email = `Request-${stamp}@Example.test`;
    const ask = { name: "Req Coach", email, whatsappNumber: null, coachingType: "Online coach", clientCount: "1–10" };
    await db.saveAccessRequest(ask);
    await db.saveAccessRequest({ ...ask, name: "Req Coach Again", whatsappNumber: "27821234567", clientCount: "11–25" });
    const mine = (await db.listAccessRequests()).filter(r => r.email === email.toLowerCase());
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ name: "Req Coach Again", whatsappNumber: "27821234567", clientCount: "11–25", status: "new", inviteCode: null });

    // Invited stays invited if they ask again; dismissed comes back as new.
    expect(await db.setAccessRequestStatus(mine[0].id, "invited", "COACHOS-TESTCODE")).toBe(true);
    await db.saveAccessRequest(ask);
    expect(await db.getAccessRequest(mine[0].id)).toMatchObject({ status: "invited", inviteCode: "COACHOS-TESTCODE" });
    await db.setAccessRequestStatus(mine[0].id, "dismissed");
    await db.saveAccessRequest(ask);
    expect((await db.getAccessRequest(mine[0].id))?.status).toBe("new");

    // The coach signs up with that email and later deletes their account.
    const coachId = (await db.createCoach({ email: email.toLowerCase(), name: "Req Coach", passwordHash: "x" })).id;
    await db.deleteCoachCompletely(coachId);
    expect(await db.getAccessRequest(mine[0].id)).toBeNull();

    await db.saveAccessRequest({ ...ask, email: `other-${stamp}@example.test` });
    const other = (await db.listAccessRequests()).find(r => r.email === `other-${stamp}@example.test`)!;
    expect(await db.deleteAccessRequest(other.id)).toBe(true);
    expect(await db.deleteAccessRequest(other.id)).toBe(false);
  });

  it("an invite locked to an email works only for that email; unlocked invites work for anyone, once", async () => {
    const stamp = Date.now().toString(36).toUpperCase();
    const locked = await db.createBetaInvite({ code: `COACHOS-LOCK${stamp}`, label: "Locked", email: "Naledi@Example.test", maxUses: 1 });
    expect(locked.email).toBe("naledi@example.test");
    expect(await db.isInviteUsable(locked.code, "stranger@example.test")).toBe(false);
    expect(await db.consumeBetaInvite(locked.code, "stranger@example.test")).toBeUndefined();
    expect(await db.isInviteUsable(locked.code, "NALEDI@example.test")).toBe(true);
    expect((await db.consumeBetaInvite(locked.code, "naledi@example.test"))?.uses).toBe(1);
    expect(await db.consumeBetaInvite(locked.code, "naledi@example.test")).toBeUndefined();

    const open = await db.createBetaInvite({ code: `COACHOS-OPEN${stamp}`, label: "Open", maxUses: 1 });
    expect(open.email).toBeNull();
    expect(await db.isInviteUsable(open.code, "anyone@example.test")).toBe(true);
    expect((await db.consumeBetaInvite(open.code, "anyone@example.test"))?.uses).toBe(1);
    await db.revokeBetaInvite(locked.code);
    await db.revokeBetaInvite(open.code);
  });

  it("counts only a coach's real clients towards the client cap", async () => {
    expect(await db.countClients(ids.coachA, { realOnly: true })).toBe(1);
    expect(await db.countClients(ids.coachB, { realOnly: true })).toBe(1);
  });

  it("activity log: lists newest first with the coach's name, filters by event, and prunes old rows", async () => {
    await db.insertActivity({ coachId: ids.coachA, event: "login", ip: "203.0.113.1", device: "Chrome on Android" });
    await db.insertActivity({ coachId: null, event: "login_failed", ip: "198.51.100.9", device: "Script or bot", detail: "no account with that email" });
    const all = await db.listActivity({ events: null, limit: 50 });
    const mine = all.find(row => row.coachId === ids.coachA && row.event === "login");
    expect(mine).toMatchObject({ coachName: "Iso A", ip: "203.0.113.1", device: "Chrome on Android" });
    const failed = await db.listActivity({ events: ["login_failed"], limit: 50 });
    expect(failed.every(row => row.event === "login_failed")).toBe(true);
    expect(await db.pruneActivity(new Date(Date.now() + 60_000))).toBeGreaterThanOrEqual(2);
    expect(await db.listActivity({ events: null, limit: 50 })).toEqual([]);
  });
});
