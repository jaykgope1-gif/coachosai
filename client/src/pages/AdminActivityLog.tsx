import { EmptyState } from "@/components/EmptyState";
import { ListSkeleton } from "@/components/Skeletons";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { ACTIVITY_EVENTS, ACTIVITY_FILTERS, ACTIVITY_KEEP_DAYS, type ActivityEvent, type ActivityFilter } from "@shared/activity";
import { History, ShieldAlert } from "lucide-react";
import { useState } from "react";

const WARNING_EVENTS = new Set<string>(["login_failed", "login_locked"]);

function when(value: Date | string) {
  return new Date(value).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/**
 * Founder-only security log: who logged in, from where and on what device,
 * failed logins, and important changes. Kept 90 days; no passwords, typed
 * emails or client details are ever stored.
 */
export default function AdminActivityLog() {
  const [filter, setFilter] = useState<ActivityFilter>("all");
  const log = trpc.admin.activityLog.useQuery({ filter });
  const rows = log.data ?? [];

  return (
    <div className="space-y-5">
      <header className="animate-rise">
        <div className="pulse-rule mb-4" />
        <h1 className="text-2xl font-semibold sm:text-[28px]">Activity log</h1>
        <p className="mt-2 text-sm text-soft">
          Founder only. Logins, failed logins, important changes and founder actions from the last {ACTIVITY_KEEP_DAYS} days, newest first. Never passwords or client details.
        </p>
      </header>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Show">
        {(Object.keys(ACTIVITY_FILTERS) as ActivityFilter[]).map(key => (
          <button
            key={key}
            type="button"
            aria-pressed={filter === key}
            onClick={() => setFilter(key)}
            className={cn("tap rounded-full border px-3.5 py-1.5 text-sm font-semibold", filter === key ? "border-lime bg-lime text-lime-foreground" : "border-border text-soft-light hover:text-foreground")}
          >
            {ACTIVITY_FILTERS[key].label}
          </button>
        ))}
      </div>

      <section className="card-surface overflow-hidden">
        {log.isLoading ? (
          <ListSkeleton rows={5} />
        ) : log.error ? (
          <div className="p-5">
            <p className="text-sm text-soft">{log.error.message}</p>
            <button type="button" onClick={() => log.refetch()} className="tap mt-3 rounded-xl bg-lime px-4 py-2 text-sm font-semibold text-lime-foreground">
              Try again
            </button>
          </div>
        ) : rows.length === 0 ? (
          <EmptyState icon={History} title="Nothing here yet">
            Logins and important changes appear here as they happen.
          </EmptyState>
        ) : (
          <ul>
            {rows.map(row => {
              const warning = WARNING_EVENTS.has(row.event);
              return (
                <li key={row.id} className="border-t border-border px-4 py-3 first:border-t-0">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                    <span className={cn("flex items-center gap-1.5 text-sm font-semibold", warning && "text-warn")}>
                      {warning && <ShieldAlert className="h-4 w-4" aria-hidden="true" />}
                      {ACTIVITY_EVENTS[row.event as ActivityEvent] ?? row.event}
                    </span>
                    <span className="tnum text-xs text-soft">{when(row.at)}</span>
                  </div>
                  <p className="mt-0.5 text-sm break-words text-soft-light">
                    {row.coachName ? `${row.coachName} · ${row.coachEmail}` : row.coachId ? `Account #${row.coachId} (deleted)` : "No account"}
                    {row.detail && <span className="text-soft"> · {row.detail}</span>}
                  </p>
                  <p className="mt-0.5 text-xs text-soft">
                    {row.device ?? "Unknown device"} · {row.ip ?? "unknown address"}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
