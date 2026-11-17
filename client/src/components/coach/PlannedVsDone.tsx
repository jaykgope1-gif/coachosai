import { cn } from "@/lib/utils";
import type { PlannedVsDone as PlannedVsDoneData, WeekProgress } from "@shared/coach";
import { Check, Minus, X } from "lucide-react";

const STATUS_STYLE = {
  done: { icon: Check, chip: "border-lime/40 bg-lime-soft text-lime", label: "done" },
  missed: { icon: X, chip: "border-danger/40 bg-danger/12 text-danger", label: "missed" },
  not_yet: { icon: Minus, chip: "border-border text-soft", label: "not done yet" },
} as const;

function shortDay(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString(undefined, { weekday: "short" });
}

function WeekRow({ title, week, compact }: { title: string; week: WeekProgress; compact?: boolean }) {
  const missed = week.days.filter(day => day.status === "missed");
  const low = week.complete && week.planned > 0 && week.done / week.planned < 0.7;
  return (
    <div>
      <div className="flex flex-wrap items-baseline gap-x-2 text-sm">
        <span className="text-soft">{title}</span>
        <span className={cn("tnum font-semibold", low ? "text-warn" : week.done === week.planned ? "text-lime" : "text-foreground")}>
          {week.done} of {week.planned} sessions done
        </span>
        {week.otherSessions.length > 0 && (
          <span className="text-xs text-soft">
            + {week.otherSessions.length} other session{week.otherSessions.length === 1 ? "" : "s"} logged
          </span>
        )}
        {compact && missed.length > 0 && (
          <span className="text-xs text-danger">missed {missed.map(day => day.label).join(", ")}</span>
        )}
      </div>
      {!compact && (
        <ul className="mt-2 flex flex-wrap gap-1.5" aria-label={`${title} program days`}>
          {week.days.map(day => {
            const style = STATUS_STYLE[day.status];
            const Icon = style.icon;
            return (
              <li
                key={day.id}
                className={cn("flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-medium", style.chip)}
                title={`${day.label}: ${style.label}${day.loggedOn ? ` (${shortDay(day.loggedOn)})` : ""}`}
              >
                <Icon className="h-3 w-3" aria-hidden="true" />
                <span>{day.label}</span>
                <span className="sr-only">{style.label}</span>
                {day.loggedOn && <span className="text-[10px] opacity-75">{shortDay(day.loggedOn)}</span>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/**
 * The assigned program against what the client logged: last week (finished)
 * and this week so far. Compact on This week cards, with day chips on the profile.
 */
export function PlannedVsDone({ data, compact = false }: { data: PlannedVsDoneData; compact?: boolean }) {
  if (!data.logsTraining) {
    return (
      <p className="text-xs text-soft">
        Program assigned, but no training logged in the last 4 weeks, so sessions can't be compared yet. Share their
        training log link.
      </p>
    );
  }
  return (
    <div className={cn("space-y-2", compact && "space-y-1")}>
      {data.lastWeek && <WeekRow title="Last week" week={data.lastWeek} compact={compact} />}
      <WeekRow title={data.lastWeek ? "This week so far" : "This week"} week={data.thisWeek} compact={compact} />
    </div>
  );
}
