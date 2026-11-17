import { PlannedVsDone } from "@/components/coach/PlannedVsDone";
import { ReminderButton } from "@/components/coach/ReminderButton";
import { initials } from "@/lib/format";
import { LIVE_QUERY_OPTIONS, trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import {
  DISMISS_REASONS,
  OUTCOME_LABEL,
  TIER_LABEL,
  type AttentionItem,
  type AttentionOutcome,
  type AttentionTier,
  type SignalSeverity,
} from "@shared/attention";
import { ArrowRight, Check, CheckCircle2, ChevronDown, Clock, Copy, Plus, Sparkles, Undo2, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Link, useLocation } from "wouter";

const TIER_STYLE: Record<AttentionTier, { text: string; dot: string; border: string }> = {
  urgent: { text: "text-danger", dot: "bg-danger", border: "border-l-danger" },
  this_week: { text: "text-warn", dot: "bg-warn", border: "border-l-warn" },
  if_time: { text: "text-soft", dot: "bg-soft", border: "border-l-border" },
};

const SEVERITY_DOT: Record<SignalSeverity, string> = {
  high: "bg-danger",
  medium: "bg-warn",
  low: "bg-soft",
};

/** "Mon 16 Nov" from a YYYY-MM-DD day. */
function weekLabel(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
}

/** A message with the client's real links in place of the placeholders. */
function messageWithLinks(text: string, checkInToken: string): string {
  const origin = window.location.origin;
  return text
    .replaceAll("{checkInLink}", `${origin}/check-in/${checkInToken}`)
    .replaceAll("{logLink}", `${origin}/log/${checkInToken}`);
}

async function copy(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(done);
  } catch {
    toast.error("Couldn't copy. Select the text and copy it instead.");
  }
}

function useResolve(onChanged: () => void) {
  const undo = trpc.attention.undo.useMutation({
    onSuccess: () => {
      toast.success("Back in your queue.");
      onChanged();
    },
    onError: error => toast.error(error.message),
  });
  const resolve = trpc.attention.resolve.useMutation({
    onSuccess: (result, input) => {
      onChanged();
      toast.success(`Marked “${OUTCOME_LABEL[input.outcome]}”.`, {
        action: { label: "Undo", onClick: () => undo.mutate({ actionId: result.id }) },
      });
    },
    onError: error => {
      toast.error(error.message);
      onChanged();
    },
  });
  return { resolve, undo };
}

function QueueCard({ item, onChanged }: { item: AttentionItem; onChanged: () => void }) {
  const [, navigate] = useLocation();
  const [showMessage, setShowMessage] = useState(false);
  const [message, setMessage] = useState(() => messageWithLinks(item.messageDraft, item.checkInToken));
  const [edited, setEdited] = useState(false);
  const [aiStep, setAiStep] = useState<string | null>(null);
  const aiDraft = trpc.attention.aiDraft.useMutation({
    onSuccess: draft => {
      setAiStep(draft.nextStep);
      // Never overwrite what the coach has started typing.
      if (!edited) setMessage(messageWithLinks(draft.message, item.checkInToken));
    },
  });
  const askAi = () => {
    if (!aiDraft.isPending) aiDraft.mutate({ clientId: item.clientId });
  };
  const toggleMessage = () => {
    setShowMessage(value => !value);
    if (!showMessage && aiDraft.isIdle) askAi();
  };
  const aiReady = aiDraft.isSuccess;
  const [note, setNote] = useState("");
  const [choosingReason, setChoosingReason] = useState(false);
  const [allSignals, setAllSignals] = useState(false);
  const shownSignals = allSignals ? item.signals : item.signals.slice(0, 3);
  const { resolve } = useResolve(onChanged);
  const style = TIER_STYLE[item.tier];

  const finish = (outcome: AttentionOutcome, reason?: string) => {
    const text = [reason, note.trim()].filter(Boolean).join(": ");
    resolve.mutate({ clientId: item.clientId, outcome, note: text || undefined, seenCheckInId: item.latestCheckInId });
  };

  const programHref = `/program-builder/${item.clientId}`;
  const secondary =
    item.action.kind === "build_program" || item.action.kind === "review_program"
      ? { label: item.action.kind === "build_program" ? "Build program" : "Open program builder", onClick: () => navigate(programHref) }
      : null;

  return (
    <article className={cn("card-surface animate-rise overflow-hidden border-l-4", style.border)}>
      <div className="p-4">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-semibold">
            {initials(item.clientName)}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <Link href={`/clients/${item.clientId}`} className="tap text-base font-semibold hover:text-lime">
                {item.clientName}
              </Link>
              {item.isSample && (
                <span className="rounded-full border border-border px-1.5 py-px text-[10px] font-semibold text-soft">Sample</span>
              )}
              {item.reopenedByNewCheckIn && (
                <span className="rounded-full bg-lime-soft px-2 py-0.5 text-[11px] font-semibold text-lime">
                  New check-in since you handled this
                </span>
              )}
            </div>
            <ul className="mt-2 space-y-1.5" aria-label="Why">
              {shownSignals.map(signal => (
                <li key={signal.code} className="flex gap-2 text-sm">
                  <span className={cn("mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full", SEVERITY_DOT[signal.severity])} aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="font-medium">{signal.title}</span>
                    <span className="text-soft"> · {signal.evidence}</span>
                  </span>
                </li>
              ))}
              {item.signals.length > shownSignals.length && (
                <li>
                  <button type="button" onClick={() => setAllSignals(true)} className="pl-3.5 text-xs font-semibold text-soft hover:text-foreground">
                    +{item.signals.length - shownSignals.length} more
                  </button>
                </li>
              )}
            </ul>
            {item.notEnoughData.length > 0 && (
              <p className="mt-2 text-xs text-soft">
                <span className="font-semibold">Not enough data:</span> {item.notEnoughData.join(", ").toLowerCase()} (their latest
                check-in didn't answer {item.notEnoughData.length === 1 ? "this" : "these"}).
              </p>
            )}
            {item.plannedVsDone?.logsTraining && (
              <div className="mt-3 rounded-lg border border-border bg-white/3 px-3 py-2">
                <div className="label-caps mb-1">Program vs logged</div>
                <PlannedVsDone data={item.plannedVsDone} compact />
              </div>
            )}
          </div>
        </div>

        <div className="mt-4 rounded-xl border border-lime/25 bg-lime-soft px-3 py-2.5">
          <div className="flex items-center gap-2">
            <span className="label-caps text-lime">Next step</span>
            {aiStep && (
              <span className="flex items-center gap-1 rounded-full border border-lime/40 px-1.5 py-px text-[10px] font-semibold text-lime">
                <Sparkles className="h-2.5 w-2.5" /> AI
              </span>
            )}
          </div>
          <p className="mt-0.5 text-sm font-medium">{aiStep ?? item.action.label}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={toggleMessage}
              className="flex items-center gap-1.5 rounded-lg border border-border bg-background/40 px-2.5 py-1.5 text-xs font-semibold text-soft hover:text-foreground"
              aria-expanded={showMessage}
            >
              <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", showMessage && "rotate-180")} />
              Suggested message
            </button>
            {item.checkInOverdue && (
              <ReminderButton clientName={item.clientName} phone={item.phone} checkInToken={item.checkInToken} />
            )}
            {secondary && (
              <button
                type="button"
                onClick={secondary.onClick}
                className="flex items-center gap-1.5 rounded-lg border border-border bg-background/40 px-2.5 py-1.5 text-xs font-semibold text-soft hover:text-foreground"
              >
                {secondary.label}
              </button>
            )}
            <Link
              href={`/clients/${item.clientId}`}
              className="flex items-center gap-1.5 rounded-lg border border-border bg-background/40 px-2.5 py-1.5 text-xs font-semibold text-soft hover:text-foreground"
            >
              Open client <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {showMessage && (
            <div className="mt-3">
              <label className="sr-only" htmlFor={`message-${item.clientId}`}>
                Suggested message to {item.clientName}
              </label>
              <textarea
                id={`message-${item.clientId}`}
                className="field min-h-24 text-sm leading-relaxed"
                value={message}
                onChange={event => {
                  setMessage(event.target.value);
                  setEdited(true);
                }}
              />
              <div className="mt-2 flex items-center justify-between gap-2">
                <span className="text-[11px] text-soft" aria-live="polite">
                  {aiDraft.isPending ? (
                    <span className="text-lime">Writing a personal draft with AI…</span>
                  ) : aiReady ? (
                    <>
                      AI draft: check it before you send.{" "}
                      <button type="button" onClick={askAi} className="font-semibold text-soft underline-offset-2 hover:text-foreground hover:underline">
                        Rewrite
                      </button>
                    </>
                  ) : aiDraft.isError ? (
                    <>
                      {aiDraft.error.message}{" "}
                      {aiDraft.error.data?.code !== "PRECONDITION_FAILED" && (
                        <button type="button" onClick={askAi} className="font-semibold underline-offset-2 hover:text-foreground hover:underline">
                          Try again
                        </button>
                      )}
                    </>
                  ) : (
                    "Edit it, then send it in your usual messaging app."
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => copy(message, "Message copied.")}
                  className="flex shrink-0 items-center gap-1.5 rounded-lg bg-lime px-3 py-1.5 text-xs font-semibold text-lime-foreground"
                >
                  <Copy className="h-3.5 w-3.5" /> Copy
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="mt-3">
          <label className="sr-only" htmlFor={`note-${item.clientId}`}>
            Note for your records
          </label>
          <input
            id={`note-${item.clientId}`}
            className="field text-sm"
            placeholder="What did you do? (optional, only you see this)"
            maxLength={400}
            value={note}
            onChange={event => setNote(event.target.value)}
          />
        </div>

        {choosingReason ? (
          <div className="mt-3">
            <div className="flex items-center justify-between">
              <span className="label-caps">Why isn't it needed?</span>
              <button type="button" onClick={() => setChoosingReason(false)} className="text-soft hover:text-foreground" aria-label="Cancel">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {DISMISS_REASONS.map(reason => (
                <button
                  key={reason}
                  type="button"
                  disabled={resolve.isPending}
                  onClick={() => finish("dismissed", reason)}
                  className="rounded-lg border border-border px-2.5 py-1.5 text-xs font-semibold text-soft hover:border-foreground/30 hover:text-foreground"
                >
                  {reason}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={resolve.isPending}
              onClick={() => finish("done")}
              className="flex items-center gap-1.5 rounded-xl bg-lime px-3.5 py-2 text-sm font-semibold text-lime-foreground disabled:opacity-60"
            >
              <Check className="h-4 w-4" /> Done
            </button>
            <button
              type="button"
              disabled={resolve.isPending}
              onClick={() => finish("snoozed")}
              className="flex items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-sm font-semibold text-soft hover:text-foreground"
            >
              <Clock className="h-4 w-4" /> Next week
            </button>
            <button
              type="button"
              disabled={resolve.isPending}
              onClick={() => setChoosingReason(true)}
              className="rounded-xl px-2 py-2 text-sm font-semibold text-soft hover:text-foreground"
            >
              Not needed
            </button>
          </div>
        )}
      </div>
    </article>
  );
}

function HandledRow({ item, onChanged }: { item: AttentionItem; onChanged: () => void }) {
  const { undo } = useResolve(onChanged);
  const resolution = item.resolution!;
  return (
    <li className="flex items-center gap-3 border-t border-border px-4 py-3 first:border-t-0">
      <CheckCircle2 className={cn("h-4 w-4 shrink-0", resolution.outcome === "done" ? "text-lime" : "text-soft")} />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2 text-sm">
          <Link href={`/clients/${item.clientId}`} className="font-semibold hover:text-lime">
            {item.clientName}
          </Link>
          <span className="text-xs text-soft">{OUTCOME_LABEL[resolution.outcome]}</span>
        </span>
        {resolution.note && <span className="block truncate text-xs text-soft">{resolution.note}</span>}
      </span>
      <button
        type="button"
        disabled={undo.isPending}
        onClick={() => undo.mutate({ actionId: resolution.id })}
        className="flex shrink-0 items-center gap-1 text-xs font-semibold text-soft hover:text-foreground"
      >
        <Undo2 className="h-3.5 w-3.5" /> Undo
      </button>
    </li>
  );
}

export default function ThisWeek() {
  const queueQuery = trpc.attention.week.useQuery(undefined, LIVE_QUERY_OPTIONS);
  const utils = trpc.useUtils();
  const [showIfTime, setShowIfTime] = useState(false);
  const refresh = () => {
    void utils.attention.week.invalidate();
    // Done marks check-ins read: keep the unread badge and roster in step.
    void utils.clients.list.invalidate();
    void utils.checkIns.inbox.invalidate();
  };

  if (queueQuery.isLoading) {
    return (
      <div className="space-y-4">
        <div className="shimmer h-24 rounded-2xl" />
        {[0, 1, 2].map(index => (
          <div key={index} className="shimmer h-48 rounded-2xl" />
        ))}
      </div>
    );
  }

  if (queueQuery.error || !queueQuery.data) {
    return (
      <div className="card-surface p-6">
        <h2 className="text-base font-semibold">We couldn't load this week</h2>
        <p className="mt-1 text-sm text-soft">{queueQuery.error?.message ?? "Please try again."}</p>
        <button
          type="button"
          onClick={() => queueQuery.refetch()}
          className="mt-4 rounded-xl bg-lime px-4 py-2 text-sm font-semibold text-lime-foreground"
        >
          Try again
        </button>
      </div>
    );
  }

  const queue = queueQuery.data;
  const byTier = (tier: AttentionTier) => queue.open.filter(item => item.tier === tier);
  const pressing = queue.open.filter(item => item.tier !== "if_time").length;
  const total = queue.open.length + queue.handled.length;
  const handledPct = total > 0 ? Math.round((queue.handled.length / total) * 100) : 100;
  const hasSample = [...queue.open, ...queue.handled].some(item => item.isSample);

  if (queue.totalClients === 0) {
    return (
      <div className="space-y-6">
        <header className="animate-rise">
          <div className="pulse-rule mb-4" />
          <div className="label-caps">Week of {weekLabel(queue.weekStart)}</div>
          <h1 className="mt-1 text-2xl font-semibold sm:text-[28px]">This week</h1>
        </header>
        <div className="card-surface p-6 text-center">
          <p className="text-sm font-semibold">No clients yet</p>
          <p className="mt-1 text-sm text-soft">
            Add your clients and send them their check-in link. Every Monday this page tells you who needs you, why, and what to do.
          </p>
          <Link
            href="/dashboard"
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-lime px-4 py-2 text-sm font-semibold text-lime-foreground"
          >
            <Plus className="h-4 w-4" /> Add a client
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <header className="animate-rise">
        <div className="pulse-rule mb-4" />
        <div className="label-caps">Week of {weekLabel(queue.weekStart)}</div>
        <h1 className="mt-1 text-2xl font-semibold sm:text-[28px]">
          {queue.open.length === 0 ? (
            <span className="text-lime">{queue.handled.length > 0 ? "All done for this week." : "Nobody needs you this week."}</span>
          ) : pressing > 0 ? (
            <>
              <span className="text-danger">{pressing}</span> {pressing === 1 ? "client needs" : "clients need"} you this week.
            </>
          ) : (
            <>Nothing pressing. {queue.open.length} worth a look if you have time.</>
          )}
        </h1>
        <p className="mt-2 text-sm text-soft">
          Most important first. Each client shows why they're here and a suggested next step. You decide what happens.
        </p>
        {hasSample && (
          <p className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-soft">
            <span className="rounded-full border border-border px-2 py-0.5 font-semibold">Sample data</span>
            Example clients for the beta, not real people or results.
          </p>
        )}
        {total > 0 && (
          <div className="mt-4">
            <div className="flex items-center justify-between text-xs text-soft">
              <span>
                <span className="tnum font-semibold text-foreground">{queue.handled.length}</span> of {total} handled
              </span>
              <span>{queue.clearCount} on track, nothing needed</span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/8" role="progressbar" aria-valuenow={handledPct} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full rounded-full bg-lime transition-all" style={{ width: `${handledPct}%` }} />
            </div>
          </div>
        )}
      </header>

      {queue.formMissing.length > 0 && (
        <p className="rounded-xl border border-border bg-white/3 px-4 py-3 text-xs leading-relaxed text-soft">
          <span className="font-semibold text-foreground">Not enough data for some checks:</span> your check-in form doesn't ask about{" "}
          {queue.formMissing.map(item => item.check.toLowerCase()).join(", ")}, so {queue.formMissing.map(item => item.feeds).join(", ")}{" "}
          can't run.{" "}
          <Link href="/check-ins/form" className="font-semibold text-lime">
            Edit your check-in questions
          </Link>
        </p>
      )}

      {(["urgent", "this_week"] as const).map(tier => {
        const items = byTier(tier);
        if (items.length === 0) return null;
        return (
          <section key={tier} className="space-y-3">
            <h2 className={cn("flex items-center gap-2 text-sm font-semibold", TIER_STYLE[tier].text)}>
              <span className={cn("h-2 w-2 rounded-full", TIER_STYLE[tier].dot)} />
              {TIER_LABEL[tier]}
              <span className="tnum text-xs font-medium text-soft">{items.length}</span>
            </h2>
            {items.map(item => (
              <QueueCard key={`${item.clientId}-${item.latestCheckInId}`} item={item} onChanged={refresh} />
            ))}
          </section>
        );
      })}

      {byTier("if_time").length > 0 && (
        <section className="space-y-3">
          <button
            type="button"
            onClick={() => setShowIfTime(value => !value)}
            className="flex items-center gap-2 text-sm font-semibold text-soft hover:text-foreground"
            aria-expanded={showIfTime || pressing === 0}
          >
            <span className="h-2 w-2 rounded-full bg-soft" />
            {TIER_LABEL.if_time}
            <span className="tnum text-xs font-medium">{byTier("if_time").length}</span>
            {pressing > 0 && <ChevronDown className={cn("h-4 w-4 transition-transform", showIfTime && "rotate-180")} />}
          </button>
          {(showIfTime || pressing === 0) &&
            byTier("if_time").map(item => <QueueCard key={`${item.clientId}-${item.latestCheckInId}`} item={item} onChanged={refresh} />)}
        </section>
      )}

      {queue.handled.length > 0 && (
        <section className="card-surface overflow-hidden">
          <h2 className="flex items-center gap-2 px-4 pt-4 pb-3 text-sm font-semibold">
            <CheckCircle2 className="h-4 w-4 text-lime" /> Handled this week
          </h2>
          <ul className="border-t border-border">
            {queue.handled.map(item => (
              <HandledRow key={item.clientId} item={item} onChanged={refresh} />
            ))}
          </ul>
        </section>
      )}

      <p className="flex items-start gap-2 text-xs leading-relaxed text-soft">
        <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        These are prompts from your clients' check-ins, sessions and logs, not medical judgements. Next Monday the list starts
        fresh; a new check-in brings a handled client back.
      </p>
    </div>
  );
}
