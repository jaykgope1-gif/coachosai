import type { CheckInAnswers, DropOffSignal } from "@shared/coach";
import { painReported } from "./checkInRules";

/**
 * Early warnings that a client may be about to quit, from plain rules over
 * their last three check-ins (no AI, so they're instant, free and explainable).
 * Clients rarely cancel out of the blue: energy, sleep or sessions slide for a
 * few weeks, a pain keeps coming back, or they stop checking in.
 */
export const QUIET_AFTER_DAYS = 7;
export const NEVER_STARTED_AFTER_DAYS = 5;

type RecentCheckIn = { answers: CheckInAnswers };

/**
 * Newest first: [this week, last week, the week before]. True if it fell
 * every week, by `minDrop` or more in all. A single bad week isn't a slide
 * (the check-in's own flag already catches that).
 */
function slidDown(values: number[], minDrop: number): boolean {
  if (values.length < 3) return false;
  const [latest, previous, oldest] = values;
  return latest < previous && previous < oldest && oldest - latest >= minDrop;
}

export function dropOffSignals(input: {
  /** Newest first; only the first three are used. */
  recent: RecentCheckIn[];
  sessionsPlanned: number;
  daysSinceCheckIn: number | null;
  daysSinceAdded: number | null;
}): DropOffSignal[] {
  const signals: DropOffSignal[] = [];
  const recent = input.recent.slice(0, 3);

  if (recent.length === 0) {
    if ((input.daysSinceAdded ?? 0) >= NEVER_STARTED_AFTER_DAYS) {
      signals.push({ key: "never_started", label: `No first check-in, ${input.daysSinceAdded} days after being added` });
    }
    return signals;
  }

  if ((input.daysSinceCheckIn ?? 0) >= QUIET_AFTER_DAYS) {
    signals.push({ key: "quiet", label: `No check-in for ${input.daysSinceCheckIn} days` });
  }

  const energy = recent.map(c => c.answers.energy);
  if (slidDown(energy, 2)) signals.push({ key: "energy_down", label: `Energy sliding for 3 weeks (${[...energy].reverse().join(" → ")} of 5)` });

  const sleep = recent.map(c => c.answers.sleep);
  if (slidDown(sleep, 2)) signals.push({ key: "sleep_down", label: `Sleep sliding for 3 weeks (${[...sleep].reverse().join(" → ")} of 5)` });

  const planned = input.sessionsPlanned;
  const done = recent.map(c => c.answers.sessionsCompleted);
  if (planned > 0 && done.length >= 2 && done[0] / planned < 0.7 && done[1] / planned < 0.7) {
    signals.push({ key: "sessions_slipping", label: `Under 70% of sessions two weeks running (${done[1]} then ${done[0]} of ${planned})` });
  } else if (planned > 0 && slidDown(done, 2) && done[0] < planned) {
    signals.push({ key: "sessions_slipping", label: `Sessions dropping (${[...done].reverse().join(" → ")} of ${planned})` });
  }

  const painWeeks = recent.filter(c => painReported(c.answers)).length;
  if (painWeeks >= 2) signals.push({ key: "pain_repeat", label: `Pain mentioned in ${painWeeks} of the last ${recent.length} check-ins` });

  return signals;
}
