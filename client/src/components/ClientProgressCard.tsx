import { parseDay, shortDate } from "@/lib/format";
import type { ClientProgress } from "@shared/coach";
import { CalendarCheck, Flame, Scale, Trophy } from "lucide-react";
import type { LucideIcon } from "lucide-react";

const DAY_MS = 24 * 60 * 60 * 1000;

function Tile({ icon: Icon, value, label, detail }: { icon: LucideIcon; value: string; label: string; detail?: string }) {
  return (
    <div className="rounded-xl border border-border bg-white/4 p-3">
      <div className="flex items-center gap-1.5 text-sm text-soft">
        <Icon className="h-4 w-4 text-lime" aria-hidden="true" />
        {label}
      </div>
      <div className="tnum mt-1 text-xl font-semibold">{value}</div>
      {detail && <div className="mt-0.5 text-sm text-soft">{detail}</div>}
    </div>
  );
}

/** Signed kg, with a real minus sign: "−1.6 kg", "+0.8 kg", "no change". */
function signedKg(value: number): string {
  if (value === 0) return "no change";
  return `${value > 0 ? "+" : "−"}${Math.abs(value).toFixed(1)} kg`;
}

/**
 * The client's own progress at the top of their training log: their check-in
 * streak, training days, bodyweight trend and personal bests. Bodyweight is
 * stated without judgement: up or down is between them and their coach.
 */
export function ClientProgressCard({ progress, coachFirstName }: { progress: ClientProgress; coachFirstName: string }) {
  const { checkInStreakWeeks: streak, trainingDaysLast30: days, personalBests, bodyweight } = progress;
  const nothingYet = streak === 0 && days === 0 && personalBests.length === 0 && !bodyweight && progress.checkInsTotal === 0;
  const recent = (iso: string) => Date.now() - parseDay(iso).getTime() < 7 * DAY_MS;

  if (nothingYet) {
    return (
      <section className="card-surface mt-6 flex items-start gap-3 p-4" aria-labelledby="progress-title">
        <Trophy className="mt-0.5 h-5 w-5 shrink-0 text-lime" aria-hidden="true" />
        <div>
          <h2 id="progress-title" className="text-base font-semibold">Your progress</h2>
          <p className="mt-1 text-base text-soft-light">
            Log your first lift or bodyweight below. Your streaks and personal bests will show up here, and {coachFirstName} sees them too.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="card-surface mt-6 p-4" aria-labelledby="progress-title">
      <h2 id="progress-title" className="flex items-center gap-2 text-base font-semibold">
        <Trophy className="h-5 w-5 text-lime" aria-hidden="true" />
        Your progress
      </h2>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Tile
          icon={Flame}
          value={streak > 0 ? `${streak} week${streak === 1 ? "" : "s"}` : "—"}
          label="Check-in streak"
          detail={streak > 1 ? "in a row. Keep it going!" : streak === 1 ? "Check in next week to grow it" : "Check in this week to start one"}
        />
        <Tile icon={CalendarCheck} value={String(days)} label="Training days" detail="in the last 30 days" />
        {bodyweight && (
          <div className="col-span-2">
            <Tile
              icon={Scale}
              value={`${bodyweight.latestKg.toFixed(1)} kg`}
              label="Bodyweight"
              detail={bodyweight.changeKg !== null && bodyweight.sinceDay ? `${signedKg(bodyweight.changeKg)} since ${shortDate(bodyweight.sinceDay)}` : "Your first entry. Log again to see the trend."}
            />
          </div>
        )}
      </div>

      {personalBests.length > 0 && (
        <div className="mt-4">
          <h3 className="text-sm font-semibold text-soft">Personal bests</h3>
          <ul className="mt-2 divide-y divide-border rounded-xl border border-border">
            {personalBests.slice(0, 5).map(best => (
              <li key={best.exercise} className="flex items-center gap-3 px-3 py-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-base font-medium">{best.exercise}</span>
                  <span className="block text-sm text-soft">{shortDate(best.loggedOn)}</span>
                </span>
                {recent(best.loggedOn) && (
                  <span className="shrink-0 rounded-full bg-lime px-2 py-0.5 text-xs font-bold text-lime-foreground">New</span>
                )}
                <span className="tnum shrink-0 text-base font-semibold">
                  {best.weightKg} kg <span className="text-sm font-normal text-soft">× {best.reps}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
