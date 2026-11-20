import { EmptyState } from "@/components/EmptyState";
import { ListSkeleton } from "@/components/Skeletons";
import { relativeDays } from "@/lib/format";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { ACTIVITY_LABEL, type ActivityStatus, type CoachActivity } from "@shared/beta";
import { Activity, CircleCheck, CircleDashed, MessageSquareQuote, TrendingDown } from "lucide-react";
import type { LucideIcon } from "lucide-react";

const STATUS_STYLE: Record<ActivityStatus, { icon: LucideIcon; tone: string }> = {
  active: { icon: CircleCheck, tone: "bg-lime-soft text-lime" },
  slowing: { icon: TrendingDown, tone: "bg-warn/12 text-warn" },
  not_started: { icon: CircleDashed, tone: "bg-danger/12 text-danger" },
};

/** Who to phone first: not started, then slowing down, then active. */
const ORDER: Record<ActivityStatus, number> = { not_started: 0, slowing: 1, active: 2 };

function StatusBadge({ status }: { status: ActivityStatus }) {
  const { icon: Icon, tone } = STATUS_STYLE[status];
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap", tone)}>
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      {ACTIVITY_LABEL[status]}
    </span>
  );
}

function CoachRow({ coach }: { coach: CoachActivity }) {
  return (
    <li className="border-t border-border px-4 py-4 first:border-t-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-base font-semibold">{coach.name}</span>
        <StatusBadge status={coach.status} />
      </div>
      <p className="mt-0.5 text-sm text-soft">
        {coach.email} · joined {relativeDays(coach.joinedAt).toLowerCase()} · last login {relativeDays(coach.lastSignedIn).toLowerCase()}
      </p>
      <p className="mt-1 text-sm text-soft-light">{coach.statusReason}</p>
      <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          ["Clients", coach.clients],
          ["Check-ins this week", `${coach.checkInsLast7} (${coach.checkInsTotal} total)`],
          ["Programs this week", coach.programsLast7],
          ["AI requests this week", coach.aiRequestsLast7],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl border border-border bg-white/3 px-3 py-2">
            <dt className="text-xs text-soft">{label}</dt>
            <dd className="tnum mt-0.5 text-base font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      {coach.survey && (
        <div className="mt-3 rounded-xl border border-lime/30 bg-lime-soft px-3 py-2.5 text-sm">
          <p className="flex items-center gap-1.5 font-semibold text-lime">
            <MessageSquareQuote className="h-4 w-4" aria-hidden="true" /> Pricing answer
          </p>
          <p className="mt-1 text-soft-light">
            {coach.survey.disappointment} without CoachOS · would pay: <strong className="text-foreground">{coach.survey.wouldPay}</strong>
          </p>
          {coach.survey.whatWouldMakeItYes && <p className="mt-1 text-soft-light">"{coach.survey.whatWouldMakeItYes}"</p>}
        </div>
      )}
    </li>
  );
}

/**
 * Founder-only: how the beta is going. Each coach is Active, Slowing down or
 * Not started (who to phone), with this week's numbers and their answer to the
 * pricing survey. Counts only: no client names or check-in content.
 */
export default function AdminActivity() {
  const activity = trpc.admin.activity.useQuery();
  const coaches = [...(activity.data ?? [])].sort((a, b) => ORDER[a.status] - ORDER[b.status] || a.name.localeCompare(b.name));
  const count = (status: ActivityStatus) => coaches.filter(coach => coach.status === status).length;
  const answered = coaches.filter(coach => coach.survey);
  const wouldPay = answered.filter(coach => coach.survey?.wouldPay === "Yes").length;
  const veryDisappointed = answered.filter(coach => coach.survey?.disappointment === "Very disappointed").length;

  return (
    <div className="space-y-5">
      <header className="animate-rise">
        <div className="pulse-rule mb-4" />
        <h1 className="text-2xl font-semibold sm:text-[28px]">Beta activity</h1>
        <p className="mt-2 text-sm text-soft">
          Founder only. Who's getting value, who to phone, and whether they'd pay. Real clients only; no client details.
        </p>
      </header>

      {activity.isLoading ? (
        <section className="card-surface">
          <ListSkeleton rows={4} />
        </section>
      ) : activity.error ? (
        <section className="card-surface p-5">
          <p className="text-sm text-soft">{activity.error.message}</p>
          <button type="button" onClick={() => activity.refetch()} className="tap mt-3 rounded-xl bg-lime px-4 py-2 text-sm font-semibold text-lime-foreground">
            Try again
          </button>
        </section>
      ) : coaches.length === 0 ? (
        <section className="card-surface">
          <EmptyState icon={Activity} title="No coaches yet">
            Create invites under Admin → Beta invites. Coaches appear here once they sign up.
          </EmptyState>
        </section>
      ) : (
        <>
          <section className="grid grid-cols-3 gap-2" aria-label="Summary">
            {(["active", "slowing", "not_started"] as const).map(status => {
              const { icon: Icon, tone } = STATUS_STYLE[status];
              return (
                <div key={status} className="card-surface min-w-0 p-3">
                  <div className={cn("flex min-h-8 items-start gap-1 text-xs font-semibold", tone.split(" ").find(c => c.startsWith("text-")))}>
                    <Icon className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{ACTIVITY_LABEL[status]}</span>
                  </div>
                  <div className="tnum mt-1.5 text-2xl font-semibold">{count(status)}</div>
                </div>
              );
            })}
          </section>

          <section className="card-surface p-4">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <MessageSquareQuote className="h-4 w-4 text-lime" aria-hidden="true" /> Would they pay?
            </h2>
            <p className="mt-1 text-sm text-soft">
              {answered.length === 0
                ? "No answers yet. Coaches are asked on their dashboard 14 days after joining."
                : `${answered.length} of ${coaches.length} answered · ${wouldPay} said yes · ${veryDisappointed} would be very disappointed without CoachOS.`}
            </p>
            {answered.length > 0 && (
              <p className="mt-1 text-xs text-soft">
                A common rule of thumb: when 40% or more would be "very disappointed", people really need the product.
              </p>
            )}
          </section>

          <section className="card-surface overflow-hidden" aria-label="Coaches, who to phone first">
            <ul>
              {coaches.map(coach => (
                <CoachRow key={coach.coachId} coach={coach} />
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
