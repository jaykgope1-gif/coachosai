import { Skeleton } from "@/components/Skeletons";
import { LIVE_QUERY_OPTIONS, trpc } from "@/lib/trpc";
import { MINUTES_SAVED, estimateMinutesSaved, formatMinutes, programsFromDrafts } from "@shared/weeklyValue";
import { CalendarCheck2, ClipboardCheck, Clock3, Dumbbell, HeartHandshake, TriangleAlert } from "lucide-react";
import type { LucideIcon } from "lucide-react";

function Stat({ icon: Icon, value, label, detail }: { icon: LucideIcon; value: number | string; label: string; detail?: string }) {
  return (
    <div className="rounded-xl border border-border bg-white/3 p-3">
      <div className="flex items-center gap-1.5 text-xs font-semibold text-soft">
        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
        {label}
      </div>
      <div className="tnum mt-1 text-2xl font-semibold">{value}</div>
      {detail && <div className="mt-0.5 text-xs text-soft">{detail}</div>}
    </div>
  );
}

/**
 * "Your week with CoachOS": what the app did for the coach in the last 7
 * days, so the value is visible rather than quietly in the background.
 * Real clients only; time saved is an estimate with the working shown.
 */
export function WeeklyValueCard({ driftingClients }: { driftingClients: number }) {
  const week = trpc.stats.weekly.useQuery(undefined, LIVE_QUERY_OPTIONS);

  if (week.isLoading) {
    return (
      <section className="card-surface p-4" aria-busy="true">
        <Skeleton className="h-5 w-48 rounded-md" />
        <Skeleton className="mt-3 h-10 w-56 rounded-xl" />
        <div className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map(index => (
            <Skeleton key={index} className="h-20 rounded-xl" />
          ))}
        </div>
      </section>
    );
  }
  if (week.error || !week.data) return null; // the rest of the dashboard still works

  const value = week.data;
  if (value.realClients === 0) {
    return (
      <section className="card-surface animate-rise flex items-start gap-3 p-4" aria-labelledby="week-title">
        <CalendarCheck2 className="mt-0.5 h-5 w-5 shrink-0 text-lime" aria-hidden="true" />
        <div>
          <h2 id="week-title" className="text-base font-semibold">Your week with CoachOS</h2>
          <p className="mt-1 text-sm text-soft">
            Once your first real client checks in, this shows what CoachOS did for you each week: check-ins handled,
            problems spotted early, programs built and the time it saved you.
          </p>
        </div>
      </section>
    );
  }

  const minutes = estimateMinutesSaved(value);
  const programs = programsFromDrafts(value);
  return (
    <section className="card-surface animate-rise p-4" aria-labelledby="week-title">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="week-title" className="flex items-center gap-2 text-base font-semibold">
          <CalendarCheck2 className="h-4 w-4 text-lime" aria-hidden="true" />
          Your week with CoachOS
        </h2>
        <span className="text-sm text-soft">Last 7 days</span>
      </div>

      <p className="mt-3 flex flex-wrap items-baseline gap-x-2">
        <Clock3 className="h-5 w-5 self-center text-lime" aria-hidden="true" />
        <span className="text-2xl font-semibold text-lime sm:text-3xl">{minutes > 0 ? `${formatMinutes(minutes)} saved` : "Nothing to count yet"}</span>
        {minutes > 0 && <span className="text-sm text-soft">on reading check-ins and writing programs</span>}
      </p>

      <div className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Stat
          icon={ClipboardCheck}
          value={value.checkIns}
          label="Check-ins handled"
          detail={value.checkIns ? `${value.summarised} summarised for you` : "None this week"}
        />
        <Stat
          icon={TriangleAlert}
          value={value.flagged + driftingClients}
          label="Spotted early"
          detail={`${value.flagged} flagged check-in${value.flagged === 1 ? "" : "s"} · ${driftingClients} drifting`}
        />
        <Stat
          icon={Dumbbell}
          value={value.programsSaved}
          label="Programs built"
          detail={value.programsAssigned ? `${value.programsAssigned} assigned to clients` : "None assigned yet"}
        />
        <Stat
          icon={HeartHandshake}
          value={`${value.activeClients}/${value.realClients}`}
          label="Clients active"
          detail={`${value.logEntries} training log entr${value.logEntries === 1 ? "y" : "ies"}`}
        />
      </div>

      <details className="mt-3 text-sm text-soft">
        <summary className="tap inline-flex cursor-pointer items-center font-semibold hover:text-foreground">How is this worked out?</summary>
        <p className="mt-1 leading-relaxed">
          From your real clients only (never sample data), over the last 7 days. Time saved is an estimate:{" "}
          {MINUTES_SAVED.perSummarisedCheckIn} minutes for each check-in the AI summarised ({value.summarised}), and{" "}
          {MINUTES_SAVED.perProgramFromDraft} minutes for each program you saved from an AI draft ({programs}) instead of
          writing it from scratch. "Spotted early" adds flagged check-ins to clients currently showing signs of drifting.
        </p>
      </details>
    </section>
  );
}
