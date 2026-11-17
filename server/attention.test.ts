import { describe, expect, it } from "vitest";
import type { CheckInAnswers } from "@shared/coach";
import {
  statusFromSignals,
  CHECK_IN_LINK_PLACEHOLDER,
  buildAttentionItem,
  buildWeeklyQueue,
  clientSignals,
  weekStartIso,
  type AttentionActionInput,
  type AttentionCheckIn,
  type AttentionClientInput,
} from "./attention";

// Wednesday 18 November 2026, midday local time.
const NOW = new Date(2026, 10, 18, 12, 0, 0);
const daysAgo = (days: number, hours = 0) => new Date(NOW.getTime() - days * 86_400_000 - hours * 3_600_000);
const isoDaysAgo = (days: number) => {
  const date = new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() - days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};

const goodAnswers: CheckInAnswers = { energy: 4, sessionsCompleted: 4, sleep: 4, pain: "None", helpRequest: "" };
let nextId = 1;
const checkIn = (days: number, answers: Partial<CheckInAnswers> = {}, extra: Partial<AttentionCheckIn> = {}): AttentionCheckIn => ({
  id: nextId++,
  submittedAt: daysAgo(days),
  answers: { ...goodAnswers, ...answers },
  flag: "ok",
  flagReason: "",
  isRead: true,
  ...extra,
});

const client = (overrides: Partial<AttentionClientInput> = {}): AttentionClientInput => ({
  id: 1,
  name: "Sam Taylor",
  isSample: false,
  checkInToken: "tok-sam",
  phone: null,
  assignedProgram: null,
  recentLifts: [],
  recentSessions: [],
  daysPerWeek: 4,
  addedAt: daysAgo(60),
  missedCheckIns: 0,
  checkIns: [checkIn(2)],
  assignedProgramUpdatedAt: daysAgo(14),
  lastLoggedOn: isoDaysAgo(1),
  ...overrides,
});

const codes = (input: AttentionClientInput) => clientSignals(input, NOW).map(signal => signal.code);

describe("the week", () => {
  it("starts on Monday", () => {
    expect(weekStartIso(NOW)).toBe("2026-11-16");
    expect(weekStartIso(new Date(2026, 10, 16, 0, 5))).toBe("2026-11-16");
    expect(weekStartIso(new Date(2026, 10, 22, 23, 59))).toBe("2026-11-16");
    expect(weekStartIso(new Date(2026, 10, 23, 0, 1))).toBe("2026-11-23");
    expect(weekStartIso(new Date(2027, 0, 1))).toBe("2026-12-28");
  });
});

describe("signals", () => {
  it("a client who checked in recently with good answers needs nothing", () => {
    expect(clientSignals(client(), NOW)).toEqual([]);
  });

  it("a new client is given five days before the first check-in is chased", () => {
    expect(codes(client({ addedAt: daysAgo(3), checkIns: [], assignedProgramUpdatedAt: daysAgo(1) }))).toEqual([]);
    const late = clientSignals(client({ addedAt: daysAgo(6), checkIns: [], assignedProgramUpdatedAt: daysAgo(1) }), NOW);
    expect(late).toMatchObject([{ code: "no_first_checkin", severity: "medium" }]);
    const later = clientSignals(client({ addedAt: daysAgo(12), checkIns: [], assignedProgramUpdatedAt: daysAgo(1) }), NOW);
    expect(later[0]).toMatchObject({ code: "no_first_checkin", severity: "high", evidence: "Added 12 days ago and hasn't sent a check-in" });
  });

  it("an overdue check-in is medium, two weeks of silence is high, and old answers aren't re-raised", () => {
    expect(clientSignals(client({ checkIns: [checkIn(9)] }), NOW)).toMatchObject([
      { code: "gone_quiet", severity: "medium", title: "Check-in overdue", evidence: "Last check-in 9 days ago" },
    ]);
    const quiet = clientSignals(client({ checkIns: [checkIn(15, { pain: "Knee sore", sessionsCompleted: 0 })] }), NOW);
    expect(quiet.map(signal => [signal.code, signal.severity])).toEqual([["gone_quiet", "high"]]);
  });

  it("pain is high and quotes the client's own words; 'none'-style answers don't count", () => {
    const [pain] = clientSignals(client({ checkIns: [checkIn(1, { pain: "  Left knee   sore after squats " })] }), NOW);
    expect(pain).toMatchObject({ code: "pain", severity: "high", evidence: "“Left knee sore after squats” (check-in yesterday)" });
    for (const nothing of ["none", "No", "n/a", "All good!", "nothing to report", "-", ""]) {
      expect(codes(client({ checkIns: [checkIn(1, { pain: nothing })] }))).toEqual([]);
    }
    // Any other text counts, even a reassuring one, so nothing slips through.
    const fine = buildAttentionItem(client({ checkIns: [checkIn(1, { pain: "Left knee felt fine all week." })] }), NOW);
    expect(fine.signals.map(signal => signal.code)).toEqual(["pain"]);
    expect(fine.messageDraft).toContain("You mentioned “Left knee felt fine all week.” How is it");
  });

  it("missed sessions use the client's days per week: 0 done is high, under 70% medium, 75% fine", () => {
    expect(clientSignals(client({ checkIns: [checkIn(1, { sessionsCompleted: 0 })] }), NOW)[0]).toMatchObject({
      code: "low_adherence",
      severity: "high",
      title: "No sessions done",
      evidence: "0 of 4 planned sessions (check-in yesterday)",
    });
    expect(clientSignals(client({ checkIns: [checkIn(1, { sessionsCompleted: 2 })] }), NOW)[0]).toMatchObject({ code: "low_adherence", severity: "medium" });
    expect(codes(client({ checkIns: [checkIn(1, { sessionsCompleted: 3 })] }))).toEqual([]);
  });

  it("spots sessions falling over three check-ins, folded into missed sessions when both apply", () => {
    const falling = client({ checkIns: [checkIn(1, { sessionsCompleted: 2 }), checkIn(8, { sessionsCompleted: 3 }), checkIn(15, { sessionsCompleted: 4 })] });
    expect(clientSignals(falling, NOW)).toMatchObject([
      { code: "low_adherence", evidence: "2 of 4 planned sessions (check-in yesterday); down from 4 → 3 → 2" },
    ]);
    const slipping = client({ daysPerWeek: 3, checkIns: [checkIn(1, { sessionsCompleted: 3 }), checkIn(8, { sessionsCompleted: 4 }), checkIn(15, { sessionsCompleted: 5 })] });
    expect(clientSignals(slipping, NOW)).toMatchObject([{ code: "adherence_dropping", severity: "medium" }]);
    // One drop after a steady run is not a trend.
    const steady = client({ checkIns: [checkIn(1, { sessionsCompleted: 3 }), checkIn(8, { sessionsCompleted: 4 }), checkIn(15, { sessionsCompleted: 4 })] });
    expect(codes(steady)).toEqual([]);
  });

  it("low energy or sleep is medium; a steady energy slide is low", () => {
    expect(clientSignals(client({ checkIns: [checkIn(1, { energy: 2, sleep: 2 })] }), NOW)[0]).toMatchObject({
      code: "low_recovery",
      title: "Low energy and poor sleep",
      evidence: "Energy 2/5, sleep 2/5 (check-in yesterday)",
    });
    const sliding = client({ checkIns: [checkIn(1, { energy: 3 }), checkIn(8, { energy: 4 }), checkIn(15, { energy: 5 })] });
    expect(clientSignals(sliding, NOW)).toMatchObject([{ code: "energy_dropping", severity: "low", evidence: "Energy 5 → 4 → 3/5 over the last 3 check-ins" }]);
  });

  it("shows the AI's flag only when the rules haven't already explained it", () => {
    const flagged = (answers: Partial<CheckInAnswers>, flagReason: string) =>
      client({ checkIns: [checkIn(1, answers, { flag: "attention", flagReason })] });
    expect(clientSignals(flagged({}, "Mentions a stressful week at work"), NOW)).toMatchObject([
      { code: "ai_flag", severity: "medium", evidence: "Mentions a stressful week at work (check-in yesterday)" },
    ]);
    expect(codes(flagged({ pain: "Shoulder" }, "Pain or niggle reported"))).toEqual(["pain"]);
  });

  it("doesn't treat 'nothing specific' as a request for help", () => {
    for (const nothing of ["Nothing specific — happy with the current plan.", "Keep it the same", "n/a", "All good"]) {
      expect(codes(client({ checkIns: [checkIn(1, { helpRequest: nothing })] }))).toEqual([]);
    }
  });

  it("unread check-ins and help requests are low on their own", () => {
    const item = buildAttentionItem(client({ checkIns: [checkIn(1, { helpRequest: "How do I brace on deadlifts?" }, { isRead: false })] }), NOW);
    expect(item.signals.map(signal => signal.code)).toEqual(["help_request", "unread_checkin"]);
    expect(item.tier).toBe("if_time");
    expect(item.action.kind).toBe("message");
    expect(item.messageDraft).toContain("“How do I brace on deadlifts?”");
  });

  it("asks for a program whenever none is assigned, and notices one left unchanged for six weeks", () => {
    expect(codes(client({ addedAt: daysAgo(4), checkIns: [checkIn(1)], assignedProgramUpdatedAt: null }))).toEqual(["no_program"]);
    expect(clientSignals(client({ addedAt: daysAgo(40), assignedProgramUpdatedAt: null }), NOW)).toMatchObject([
      { code: "no_program", severity: "low", evidence: "No program assigned in CoachOS since they were added 40 days ago" },
    ]);
    const stale = clientSignals(client({ assignedProgramUpdatedAt: daysAgo(50) }), NOW);
    expect(stale).toMatchObject([{ code: "program_stale", title: "Same program for 7 weeks" }]);
  });

  it("notices a client who stopped logging, but not one who never logged or left long ago", () => {
    expect(codes(client({ lastLoggedOn: isoDaysAgo(20) }))).toEqual(["logging_stopped"]);
    expect(codes(client({ lastLoggedOn: null }))).toEqual([]);
    expect(codes(client({ lastLoggedOn: isoDaysAgo(90) }))).toEqual([]);
  });

  it("the sample roster's missed streak counts while the last check-in is recent", () => {
    expect(clientSignals(client({ missedCheckIns: 3, checkIns: [checkIn(5)] }), NOW)).toMatchObject([{ code: "missed_streak", severity: "high" }]);
  });
});

describe("the suggested step", () => {
  it("follows the most serious signal and writes a message in plain words", () => {
    const item = buildAttentionItem(client({ checkIns: [checkIn(1, { pain: "Lower back tight", sessionsCompleted: 1, energy: 2 })] }), NOW);
    expect(item.tier).toBe("urgent");
    expect(item.signals.map(signal => signal.code)).toEqual(["pain", "low_adherence", "low_recovery"]);
    expect(item.action).toEqual({ kind: "message", label: "Ask how it feels and adjust this week's sessions around it" });
    expect(item.messageDraft).toMatch(/^Hi Sam, thanks for your check-in\. You mentioned “Lower back tight”/);
    expect(item.messageDraft).toContain("physio or doctor");
  });

  it("a client with no check-in yet gets their check-in link in the message", () => {
    const item = buildAttentionItem(client({ addedAt: daysAgo(12), checkIns: [] }), NOW);
    expect(item.action.kind).toBe("resend_checkin");
    expect(item.messageDraft).toContain(CHECK_IN_LINK_PLACEHOLDER);
    expect(item.latestCheckInId).toBeNull();
  });
});

describe("the weekly queue", () => {
  const roster = () => [
    client({ id: 1, name: "Ana", checkIns: [checkIn(1, { sessionsCompleted: 2 })] }),
    client({ id: 2, name: "Ben", checkIns: [checkIn(1, { pain: "Wrist" })] }),
    client({ id: 3, name: "Cal" }),
    client({ id: 4, name: "Dee", checkIns: [checkIn(1, {}, { isRead: false })] }),
  ];
  const action = (clientId: number, createdAt: Date, extra: Partial<AttentionActionInput> = {}): AttentionActionInput => ({
    id: nextId++,
    clientId,
    outcome: "done",
    note: null,
    createdAt,
    ...extra,
  });

  it("puts the most pressing clients first and counts the ones with nothing to do", () => {
    const queue = buildWeeklyQueue(roster(), [], NOW);
    expect(queue.weekStart).toBe("2026-11-16");
    expect(queue.open.map(item => [item.clientName, item.tier])).toEqual([
      ["Ben", "urgent"],
      ["Ana", "this_week"],
      ["Dee", "if_time"],
    ]);
    expect(queue.clearCount).toBe(1);
    expect(queue.totalClients).toBe(4);
    expect(queue.handled).toEqual([]);
  });

  it("moves a handled client out of the way with the coach's note, newest action winning", () => {
    const queue = buildWeeklyQueue(
      roster(),
      [
        action(2, daysAgo(0, 3), { outcome: "snoozed" }),
        action(2, daysAgo(0, 1), { outcome: "done", note: "Swapped push-ups for floor press" }),
      ],
      NOW
    );
    expect(queue.open.map(item => item.clientName)).toEqual(["Ana", "Dee"]);
    expect(queue.handled).toHaveLength(1);
    expect(queue.handled[0]).toMatchObject({ clientName: "Ben", resolution: { outcome: "done", note: "Swapped push-ups for floor press" } });
  });

  it("keeps a handled client in 'handled' even once their signals clear", () => {
    const people = roster();
    people[3].checkIns[0].isRead = true; // marking Dee done marked her check-in read
    const queue = buildWeeklyQueue(people, [action(4, daysAgo(0, 1))], NOW);
    expect(queue.handled.map(item => [item.clientName, item.signals.length])).toEqual([["Dee", 0]]);
    expect(queue.clearCount).toBe(1);
  });

  it("reopens a handled client when a new check-in arrives afterwards", () => {
    const people = roster();
    const queue = buildWeeklyQueue(people, [action(2, daysAgo(2))], NOW);
    const ben = queue.open.find(item => item.clientName === "Ben")!;
    expect(ben.reopenedByNewCheckIn).toBe(true);
    expect(ben.resolution).toBeNull();
    expect(queue.handled).toEqual([]);
  });
});

describe("program vs logged sessions", () => {
  const days = [
    { id: "a", day: "Day 1", focus: "Upper", exercises: [{ id: "a1", name: "Bench press", sets: 3, reps: "8", notes: "" }] },
    { id: "b", day: "Day 2", focus: "Lower", exercises: [{ id: "b1", name: "Back squat", sets: 3, reps: "8", notes: "" }] },
    { id: "c", day: "Day 3", focus: "Pull", exercises: [{ id: "c1", name: "Deadlift", sets: 3, reps: "5", notes: "" }] },
  ];
  // Last week is Mon 9 – Sun 15 Nov; the week before starts 2 Nov.
  const program = { days, assignedAt: daysAgo(40) };

  it("flags a client who logs but did under 70% of last week's program days, naming the missed days", () => {
    const item = buildAttentionItem(
      client({ assignedProgram: program, recentLifts: [{ loggedOn: "2026-11-03", exercise: "Bench press" }, { loggedOn: "2026-11-10", exercise: "Back squat" }] }),
      NOW
    );
    expect(item.signals).toMatchObject([
      { code: "planned_missed", severity: "medium", evidence: "Logged 1 of 3 program days last week; missed Day 1 · Upper, Day 3 · Pull" },
    ]);
    expect(item.messageDraft).toContain("I saw 1 of 3 program sessions logged last week");
    expect(item.plannedVsDone?.lastWeek?.done).toBe(1);
  });

  it("stays quiet for clients who don't log, and when the check-in already said sessions were missed", () => {
    expect(codes(client({ assignedProgram: program, recentLifts: [] }))).toEqual([]);
    const both = client({
      assignedProgram: program,
      recentLifts: [{ loggedOn: "2026-11-03", exercise: "Bench press" }],
      checkIns: [checkIn(1, { sessionsCompleted: 1 })],
    });
    expect(codes(both)).toEqual(["low_adherence"]);
  });

  it("offers a reminder only when the check-in is overdue", () => {
    expect(buildAttentionItem(client({ checkIns: [checkIn(9)] }), NOW).checkInOverdue).toBe(true);
    expect(buildAttentionItem(client({ addedAt: daysAgo(6), checkIns: [] }), NOW).checkInOverdue).toBe(true);
    expect(buildAttentionItem(client({ checkIns: [checkIn(1, { pain: "Knee" })] }), NOW).checkInOverdue).toBe(false);
  });
});

describe("the Clients page status", () => {
  it("uses the same signals as This week: drifting is at risk, other pressing reasons need attention, low-only is on track", () => {
    expect(statusFromSignals(clientSignals(client({ checkIns: [checkIn(15)] }), NOW))).toEqual({ status: "at_risk", reason: "Gone quiet: Last check-in 15 days ago" });
    expect(statusFromSignals(clientSignals(client({ checkIns: [checkIn(1, { pain: "Wrist" })] }), NOW))).toEqual({
      status: "needs_attention",
      reason: "Reported pain or a niggle: “Wrist” (check-in yesterday)",
    });
    expect(statusFromSignals(clientSignals(client({ checkIns: [checkIn(1, {}, { isRead: false })] }), NOW))).toBeNull();
    expect(statusFromSignals([])).toBeNull();
  });

  it("keeps a long reason short", () => {
    const pain = statusFromSignals(clientSignals(client({ checkIns: [checkIn(1, { pain: "x".repeat(300) })] }), NOW))!.reason;
    expect(pain.length).toBeLessThanOrEqual(140);
    const flagged = statusFromSignals([{ code: "ai_flag", severity: "medium", title: "Check-in flagged", evidence: "y".repeat(300) }])!.reason;
    expect(flagged.length).toBe(140);
    expect(flagged.endsWith("…")).toBe(true);
  });
});

