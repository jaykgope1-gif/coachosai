import { describe, expect, it } from "vitest";
import { SAMPLE_CLIENTS, SAMPLE_PRIYA_LIFTS, SAMPLE_PROGRAMS, SAMPLE_TEMPLATE } from "./sampleData";
import { SAMPLE_SUMMARIES } from "./sampleSummaries";
import { buildWeeklyQueue, type AttentionClientInput } from "./attention";
import { shiftIsoDays, todayIso, weekStartIso } from "./logs";

const DAY = 86_400_000;

/** The sample roster as seed.ts writes it, as the queue sees it on a given day. */
function sampleRoster(now: Date): AttentionClientInput[] {
  const ago = (days: number) => new Date(now.getTime() - days * DAY);
  const lastMonday = shiftIsoDays(weekStartIso(now), -7);
  return SAMPLE_CLIENTS.map((sample, index) => {
    const program = SAMPLE_PROGRAMS[sample.name];
    return {
      id: index + 1,
      name: sample.name,
      isSample: true,
      checkInToken: `t${index}`,
      phone: null,
      daysPerWeek: sample.daysPerWeek,
      addedAt: ago(sample.startedDaysAgo),
      missedCheckIns: sample.missedCheckIns,
      checkIns: [...sample.checkIns]
        .sort((a, b) => a.daysAgo - b.daysAgo)
        .map((checkIn, i) => ({
          id: index * 10 + i,
          submittedAt: ago(checkIn.daysAgo),
          answers: checkIn.answers,
          flag: SAMPLE_SUMMARIES[checkIn.key].flag,
          flagReason: SAMPLE_SUMMARIES[checkIn.key].flagReason,
          isRead: checkIn.read,
        })),
      assignedProgramUpdatedAt: ago(28),
      assignedProgram: {
        assignedAt: ago(28),
        days: program.days.map(([day, focus, exercises], d) => ({ id: `s${d}`, day, focus, exercises: exercises.map(([name, reps], e) => ({ id: `s${d}-${e}`, name, sets: 3, reps, notes: "" })) })),
      },
      recentLifts:
        sample.name === "Priya Shah"
          ? SAMPLE_PRIYA_LIFTS.map(([offset, exercise]) => ({ loggedOn: shiftIsoDays(lastMonday, offset), exercise })).filter(lift => lift.loggedOn <= todayIso(now))
          : [],
      recentSessions: [],
      lastLoggedOn: null,
    };
  });
}

describe("the sample roster", () => {
  // Whatever weekday the demo is seeded on.
  for (const [label, now] of [
    ["Monday", new Date(2026, 10, 16, 9)],
    ["Wednesday", new Date(2026, 10, 18, 12)],
    ["Sunday", new Date(2026, 10, 22, 20)],
  ] as const) {
    it(`shows a realistic This week queue: 4 clients need you (${label})`, () => {
      const queue = buildWeeklyQueue(sampleRoster(now), [], now);
      const pressing = queue.open.filter(item => item.tier !== "if_time");
      expect(pressing.map(item => item.clientName)).toEqual(["Tom Ellery", "Dana Whitfield", "Josh Barrett", "Priya Shah"]);
      expect(pressing.map(item => item.signals[0].code)).toEqual(["pain", "low_adherence", "gone_quiet", "planned_missed"]);
      expect(queue.open.filter(item => item.tier === "if_time").map(item => item.clientName)).toEqual(["Lena Novak"]);
      expect(queue.clearCount).toBe(4);
      const priya = pressing[3].plannedVsDone!;
      expect(priya.lastWeek).toMatchObject({ planned: 3, done: 1, otherSessions: [expect.any(String)] });
    });
  }

  it("every check-in has a summary that doesn't contradict a clear client's answers", () => {
    for (const sample of SAMPLE_CLIENTS) for (const checkIn of sample.checkIns) expect(SAMPLE_SUMMARIES[checkIn.key]).toBeDefined();
    for (const name of ["Marcus Reid", "Sam Okoro", "Chris Doyle", "Aisha Khan", "Lena Novak"]) {
      const latest = SAMPLE_CLIENTS.find(sample => sample.name === name)!.checkIns.sort((a, b) => a.daysAgo - b.daysAgo)[0];
      expect(SAMPLE_SUMMARIES[latest.key].flag).toBe("ok");
    }
  });

  it("every sample client has a program, and the sample template comes from one", () => {
    for (const sample of SAMPLE_CLIENTS) expect(SAMPLE_PROGRAMS[sample.name]).toBeDefined();
    expect(SAMPLE_PROGRAMS[SAMPLE_TEMPLATE.program]).toBeDefined();
    expect(SAMPLE_TEMPLATE.name).toMatch(/^Sample/);
  });
});
