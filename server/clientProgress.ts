import type { ClientProgress } from "@shared/coach";
import { sameExercise, shiftIsoDays, todayIso } from "./logs";

/**
 * The client's own progress, for their private pages: things to be proud of,
 * worded neutrally (bodyweight up or down is the coach's call, not ours).
 * Pure functions over plain data; db.ts loads the rows.
 */

/** Monday (YYYY-MM-DD) of the week containing a calendar day. */
export function mondayOf(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  const offset = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - offset);
  return date.toISOString().slice(0, 10);
}

/**
 * Weeks in a row (Monday to Sunday) with at least one check-in, counting back
 * from this week. A week that hasn't had its check-in yet doesn't break the
 * streak until it's over: a client who checked in every week up to last week
 * still has their streak on Monday morning.
 */
export function checkInStreakWeeks(checkInDays: string[], today = todayIso()): number {
  const weeks = new Set(checkInDays.map(mondayOf));
  let week = mondayOf(today);
  if (!weeks.has(week)) week = shiftIsoDays(week, -7);
  let streak = 0;
  while (weeks.has(week)) {
    streak += 1;
    week = shiftIsoDays(week, -7);
  }
  return streak;
}

/**
 * Heaviest weight ever logged per exercise (first spelling wins, ignoring
 * case and spacing), most recently set first. Bodyweight-only lifts (0 kg)
 * aren't "bests".
 */
export function personalBests(
  lifts: { exercise: string; weightKg: number; reps: number; loggedOn: string }[],
  limit = 20
): ClientProgress["personalBests"] {
  const best: ClientProgress["personalBests"] = [];
  const ordered = [...lifts].sort((a, b) => a.loggedOn.localeCompare(b.loggedOn));
  for (const lift of ordered) {
    if (lift.weightKg <= 0) continue;
    const existing = best.find(entry => sameExercise(entry.exercise, lift.exercise));
    if (!existing) best.push({ exercise: lift.exercise.trim(), weightKg: lift.weightKg, reps: lift.reps, loggedOn: lift.loggedOn });
    else if (lift.weightKg > existing.weightKg) Object.assign(existing, { weightKg: lift.weightKg, reps: lift.reps, loggedOn: lift.loggedOn });
  }
  return best.sort((a, b) => b.loggedOn.localeCompare(a.loggedOn) || b.weightKg - a.weightKg).slice(0, limit);
}

export function buildClientProgress(input: {
  checkInDays: string[];
  lifts: { exercise: string; weightKg: number; reps: number; loggedOn: string }[];
  /** Oldest and newest bodyweight entries. */
  firstWeight: { loggedOn: string; weightKg: number } | null;
  latestWeight: { loggedOn: string; weightKg: number } | null;
  today?: string;
}): ClientProgress {
  const today = input.today ?? todayIso();
  const monthAgo = shiftIsoDays(today, -29);
  const trainingDays = new Set(input.lifts.filter(lift => lift.loggedOn >= monthAgo).map(lift => lift.loggedOn));
  const { firstWeight, latestWeight } = input;
  return {
    checkInStreakWeeks: checkInStreakWeeks(input.checkInDays, today),
    checkInsTotal: input.checkInDays.length,
    trainingDaysLast30: trainingDays.size,
    personalBests: personalBests(input.lifts),
    bodyweight:
      latestWeight && firstWeight && firstWeight.loggedOn < latestWeight.loggedOn
        ? {
            latestKg: latestWeight.weightKg,
            changeKg: Math.round((latestWeight.weightKg - firstWeight.weightKg) * 10) / 10,
            sinceDay: firstWeight.loggedOn,
          }
        : latestWeight
          ? { latestKg: latestWeight.weightKg, changeKg: null, sinceDay: null }
          : null,
  };
}
