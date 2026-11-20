import { StatusPill } from "@/components/coach/StatusPill";
import { useCoach } from "@/hooks/useCoach";
import { EmptyState } from "@/components/EmptyState";
import { NudgeComposer } from "@/components/coach/NudgeComposer";
import { PricingSurveyCard } from "@/components/coach/PricingSurveyCard";
import { ReminderRound } from "@/components/coach/ReminderRound";
import { WeeklyValueCard } from "@/components/coach/WeeklyValueCard";
import { WhatsAppField } from "@/components/coach/WhatsAppField";
import { ListSkeleton, Skeleton } from "@/components/Skeletons";
import { ATTENTION_ACTION_LABEL, needsAttentionToday, type AttentionItem } from "@/lib/attention";
import { AWAITING_FIRST_CHECK_IN, adherenceLabel, averageAdherence, initials, relativeDays } from "@/lib/format";
import { LIVE_QUERY_OPTIONS, trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import type { ClientSummary } from "@shared/coach";
import { BETA_DATA_NOTICE } from "@shared/const";
import { ArrowRight, CheckCircle2, HeartHandshake, Inbox, Plus, RotateCcw, Sparkles, TriangleAlert, UserPlus, Users } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useLocation } from "wouter";

/** One row of "Needs attention today": who, why, and the single thing to do. */
function AttentionRow({ item }: { item: AttentionItem }) {
  const [, navigate] = useLocation();
  const [nudging, setNudging] = useState(false);
  const { client, action, reason } = item;
  const run = () => {
    if (action === "read") return navigate(`/check-ins?client=${client.id}`);
    if (action === "review") return navigate(`/clients/${client.id}`);
    setNudging(true);
  };
  const ActionIcon = action === "read" ? Inbox : action === "nudge" ? HeartHandshake : ArrowRight;
  return (
    <li className="border-t border-border px-4 py-3 first:border-t-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <button type="button" onClick={() => navigate(`/clients/${client.id}`)} className="group flex min-w-0 flex-1 basis-56 items-center gap-3 text-left">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-semibold">
            {initials(client.name)}
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="truncate text-sm font-semibold group-hover:text-lime">{client.name}</span>
              <StatusPill status={client.status} />
            </span>
            <span className="mt-0.5 block text-sm text-soft">{reason}</span>
          </span>
        </button>
        {!nudging && (
          <button
            type="button"
            onClick={run}
            className={cn(
              "tap flex shrink-0 items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold transition-colors max-sm:ml-13",
              action === "review" ? "border border-border text-foreground hover:border-lime/50" : "border border-lime/40 bg-lime-soft text-lime hover:bg-lime/20"
            )}
          >
            <ActionIcon className="h-4 w-4" aria-hidden="true" />
            {ATTENTION_ACTION_LABEL[action]}
          </button>
        )}
      </div>
      {nudging && (
        <NudgeComposer
          startOpen
          clientId={client.id}
          clientName={client.name}
          whatsappNumber={client.whatsappNumber}
          checkInToken={client.checkInToken}
          onClose={() => setNudging(false)}
        />
      )}
    </li>
  );
}

function NeedsAttentionToday({ clients }: { clients: ClientSummary[] }) {
  const items = needsAttentionToday(clients);
  return (
    <section className="card-surface animate-rise overflow-hidden" aria-labelledby="attention-title">
      <div className="flex flex-wrap items-baseline justify-between gap-2 px-4 pt-4 pb-3">
        <h2 id="attention-title" className="flex items-center gap-2 text-base font-semibold">
          <TriangleAlert className="h-4 w-4 text-warn" aria-hidden="true" />
          Needs attention today
        </h2>
        <span className="text-sm text-soft">
          {items.length === 0 ? "All clear" : `${items.length} ${items.length === 1 ? "client" : "clients"}`}
        </span>
      </div>
      {items.length === 0 ? (
        <div className="flex items-center gap-3 border-t border-border px-4 py-5">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-lime" aria-hidden="true" />
          <p className="text-sm text-soft">
            {clients.length === 0
              ? "Add a client below and send them their check-in link. Anyone who needs you will show up here."
              : "Nobody needs you right now: no unread flagged check-ins, and everyone has checked in recently."}
          </p>
        </div>
      ) : (
        <ul className="border-t border-border">
          {items.map(item => (
            <AttentionRow key={item.client.id} item={item} />
          ))}
        </ul>
      )}
    </section>
  );
}

function RosterRow({ client }: { client: ClientSummary }) {
  const [, navigate] = useLocation();
  return (
    <button
      type="button"
      onClick={() => navigate(`/clients/${client.id}`)}
      className="group flex min-h-16 w-full items-center gap-3 border-t border-border px-4 py-3 text-left transition-colors first:border-t-0 hover:bg-white/4 sm:gap-4"
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-semibold">
        {initials(client.name)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold">{client.name}</span>
        <span className="mt-0.5 flex items-center gap-2 text-xs text-soft">
          {client.unreadCheckIns > 0 && (
            <span className="shrink-0 rounded-full bg-lime-soft px-1.5 py-px font-bold text-lime">
              {client.unreadCheckIns} new
            </span>
          )}
          <span className="truncate">
            {client.awaitingFirstCheckIn ? AWAITING_FIRST_CHECK_IN : `${client.goal} · ${client.daysPerWeek}×/week`}
          </span>
        </span>
      </span>
      <span className="hidden w-28 shrink-0 text-right sm:block">
        <span className="tnum block text-sm font-semibold">{adherenceLabel(client)}</span>
        <span className="block text-xs text-soft">{client.awaitingFirstCheckIn ? "no check-in yet" : "adherence"}</span>
      </span>
      <span className="hidden w-24 shrink-0 text-right text-xs text-soft md:block">
        {relativeDays(client.lastCheckInAt)}
      </span>
      <span className="flex shrink-0 justify-end sm:w-36">
        <StatusPill status={client.status} />
      </span>
    </button>
  );
}

const FIRST_STEPS_DISMISSED_KEY = "coachos.firstStepsDismissed";

/**
 * A short checklist for new coaches. Steps tick themselves from real data
 * where possible; the coach can hide it once they're set up.
 */
function FirstSteps({ clients }: { clients: ClientSummary[] }) {
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(FIRST_STEPS_DISMISSED_KEY) === "1";
    } catch {
      return false;
    }
  });
  const realClients = clients.filter(client => !client.isSample);
  const steps = [
    { done: realClients.length > 0, title: "Add your first client", detail: "Dashboard → Add client. First name or initials only." },
    {
      done: realClients.some(client => client.lastCheckInAt),
      title: "Send their check-in link",
      detail: "Open the client → Share with client → Copy check-in link, and send it to them. Their answers arrive in Check-ins with an AI summary.",
    },
    {
      done: false,
      title: "Build a program draft",
      detail: "Open the client → Build a program. It's an AI draft for you to review and edit before you send anything.",
    },
    { done: false, title: "Share their training log link", detail: "Open the client → Share with client → Copy training log link, so they can log weight and lifts." },
    { done: false, title: "Set your own password", detail: "If you were given a temporary password, change it in Account settings." },
  ];
  if (hidden) return null;
  const hide = () => {
    setHidden(true);
    try {
      localStorage.setItem(FIRST_STEPS_DISMISSED_KEY, "1");
    } catch {
      // Private browsing may block storage; hiding still works for this visit.
    }
  };

  return (
    <section className="card-surface animate-rise p-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold">First steps</h2>
        <button type="button" onClick={hide} className="tap -my-2 inline-flex items-center text-sm font-semibold text-soft hover:text-foreground">
          Hide this
        </button>
      </div>
      <ol className="mt-3 space-y-2.5">
        {steps.map((step, index) => (
          <li key={step.title} className="flex gap-3">
            <span
              className={cn(
                "flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
                step.done ? "bg-lime text-lime-foreground" : "border border-border text-soft"
              )}
              aria-label={step.done ? "Done" : `Step ${index + 1}`}
            >
              {step.done ? "✓" : index + 1}
            </span>
            <span className="min-w-0">
              <span className={cn("block text-sm font-medium", step.done && "text-soft line-through")}>{step.title}</span>
              <span className="block text-xs text-soft">{step.detail}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

export default function Dashboard() {
  const { coach } = useCoach();
  const [, navigate] = useLocation();
  const clientsQuery = trpc.clients.list.useQuery(undefined, LIVE_QUERY_OPTIONS);
  const [showAdd, setShowAdd] = useState(false);
  // Email is optional and hidden unless the coach asks for it: the beta needs first names or initials only.
  const [showAddEmail, setShowAddEmail] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", whatsappNumber: "", goal: "", experienceLevel: "Beginner", daysPerWeek: 3, equipment: "", injuriesNotes: "" });
  const createClient = trpc.clients.create.useMutation({
    onSuccess: result => {
      toast.success("Client added.");
      setShowAdd(false);
      setShowAddEmail(false);
      setForm({ name: "", email: "", whatsappNumber: "", goal: "", experienceLevel: "Beginner", daysPerWeek: 3, equipment: "", injuriesNotes: "" });
      clientsQuery.refetch();
      // The profile opens with "Send <name> their welcome": their two links in one WhatsApp message.
      navigate(`/clients/${result.id}?welcome=1`);
    },
    onError: error => toast.error(error.message),
  });
  const startFresh = trpc.clients.startFresh.useMutation({
    onSuccess: result => {
      toast.success(result.removed ? `Removed ${result.removed} sample clients.` : "No sample data to remove.");
      clientsQuery.refetch();
    },
    onError: error => toast.error(error.message),
  });

  if (clientsQuery.isLoading) {
    return (
      <div className="space-y-5">
        <div className="space-y-3">
          <Skeleton className="h-0.5 w-9 rounded-full" />
          <Skeleton className="h-8 w-3/4 max-w-md rounded-xl" />
        </div>
        <div className="card-surface overflow-hidden">
          <ListSkeleton rows={3} />
        </div>
        <div className="card-surface overflow-hidden">
          <ListSkeleton rows={5} />
        </div>
      </div>
    );
  }

  if (clientsQuery.error) {
    return (
      <div className="card-surface p-6">
        <h2 className="text-base font-semibold">We couldn't load your roster</h2>
        <p className="mt-1 text-sm text-soft">{clientsQuery.error.message}</p>
        <button
          type="button"
          onClick={() => clientsQuery.refetch()}
          className="mt-4 rounded-xl bg-lime px-4 py-2 text-sm font-semibold text-lime-foreground"
        >
          Try again
        </button>
      </div>
    );
  }

  const clients = clientsQuery.data ?? [];
  const counts = {
    at_risk: clients.filter(client => client.status === "at_risk").length,
    needs_attention: clients.filter(client => client.status === "needs_attention").length,
    on_track: clients.filter(client => client.status === "on_track").length,
  };
  const attention = needsAttentionToday(clients);
  const avgAdherence = averageAdherence(clients);
  const firstName = coach?.name?.split(" ")[0] ?? "Coach";

  return (
    <div className="space-y-6">
      <header className="animate-rise">
        <div className="pulse-rule mb-4" />
        <h1 className="text-2xl font-semibold sm:text-[28px]">
          {clients.length} {clients.length === 1 ? "client" : "clients"}.{" "}
          {attention.length === 0 ? (
            <span className="text-lime">Nothing needs you today.</span>
          ) : (
            <span className="text-warn">
              {attention.length} {attention.length === 1 ? "needs" : "need"} you today.
            </span>
          )}
        </h1>
        <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-soft">
          <span>Good to see you, {firstName}.</span>
          {clients.some(client => client.isSample) && (
            <>
              <span className="rounded-full border border-border px-2 py-0.5 text-xs font-semibold">Sample data</span>
              <span className="text-xs">Example clients for the beta — not real people or results.</span>
            </>
          )}
        </p>
      </header>

      <NeedsAttentionToday clients={clients} />

      <PricingSurveyCard />

      <ReminderRound clients={clients} />

      <WeeklyValueCard driftingClients={clients.filter(client => !client.isSample && client.dropOffSignals.length > 0).length} />

      <FirstSteps clients={clients} />

      <section className="card-surface animate-rise overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-4 pb-3">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <Users className="h-4 w-4 text-soft" aria-hidden="true" />
              Your roster
            </h2>
            {clients.length > 0 && (
              <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-soft">
                <span>{counts.at_risk} at risk</span>
                <span>{counts.needs_attention} need attention</span>
                <span>{counts.on_track} on track</span>
                <span>Avg adherence {avgAdherence === null ? "—" : `${avgAdherence}%`}</span>
              </p>
            )}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => navigate("/program-builder")}
              className="tap flex items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-sm font-semibold text-soft transition-colors hover:text-foreground"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              Build a program
            </button>
            <button
              type="button"
              onClick={() => setShowAdd(value => !value)}
              aria-expanded={showAdd}
              className="tap flex items-center gap-1.5 rounded-xl bg-lime px-3.5 py-2 text-sm font-semibold text-lime-foreground transition-opacity hover:opacity-90"
            >
              <Plus className="h-4 w-4" aria-hidden="true" /> Add client
            </button>
          </div>
        </div>

        {showAdd && (
          <form className="border-t border-border bg-white/3 p-4" onSubmit={event => { event.preventDefault(); createClient.mutate(form); }}>
            <p className="mb-4 rounded-xl border border-lime/25 bg-lime-soft px-3 py-2 text-xs leading-relaxed text-soft">
              {BETA_DATA_NOTICE}
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              {([
                ["name", "First name or initials", "e.g. Alex M."],
                ...(showAddEmail ? ([["email", "Email (optional)", "Only if you need it"]] as const) : []),
                ["goal", "Goal", "Build strength"],
                ["equipment", "Equipment", "Full gym"],
                ["injuriesNotes", "Injuries / notes", "None reported"],
              ] as const).map(([key, label, placeholder]) => (
                <div key={key} className={key === "injuriesNotes" ? "sm:col-span-2" : ""}>
                  <label className="label-caps" htmlFor={`add-${key}`}>{label}</label>
                  <input id={`add-${key}`} className="field mt-1.5" maxLength={key === "injuriesNotes" ? 1000 : key === "email" ? 320 : key === "equipment" ? 255 : 160} placeholder={placeholder} required={key !== "injuriesNotes" && key !== "email"} value={form[key]} onChange={event => setForm(current => ({ ...current, [key]: event.target.value }))} />
                </div>
              ))}
              <WhatsAppField value={form.whatsappNumber} onChange={whatsappNumber => setForm(current => ({ ...current, whatsappNumber }))} />
              <div>
                <label className="label-caps" htmlFor="add-level">Experience</label>
                <select id="add-level" className="field mt-1.5" value={form.experienceLevel} onChange={event => setForm(current => ({ ...current, experienceLevel: event.target.value }))}>{["Beginner", "Intermediate", "Advanced"].map(level => <option key={level}>{level}</option>)}</select>
              </div>
              <div>
                <label className="label-caps" htmlFor="add-days">Days / week</label>
                <select id="add-days" className="field mt-1.5" value={form.daysPerWeek} onChange={event => setForm(current => ({ ...current, daysPerWeek: Number(event.target.value) }))}>{[1, 2, 3, 4, 5, 6, 7].map(days => <option key={days} value={days}>{days}</option>)}</select>
              </div>
            </div>
            {!showAddEmail && (
              <button type="button" onClick={() => setShowAddEmail(true)} className="mt-3 text-xs font-semibold text-soft hover:text-foreground">
                + Add an email (optional, not needed for the beta)
              </button>
            )}
            <div className="mt-3 flex justify-end gap-2"><button type="button" onClick={() => setShowAdd(false)} className="tap rounded-xl border border-border px-3 py-2 text-sm font-semibold text-soft">Cancel</button><button type="submit" disabled={createClient.isPending} className="tap rounded-xl bg-lime px-3.5 py-2 text-sm font-semibold text-lime-foreground">{createClient.isPending ? "Adding…" : "Add client"}</button></div>
          </form>
        )}

        {clients.length === 0 ? (
          <EmptyState
            className="border-t border-border"
            icon={UserPlus}
            title="No clients yet"
            action={
              !showAdd && (
                <button type="button" onClick={() => setShowAdd(true)} className="tap rounded-xl bg-lime px-4 py-2 text-sm font-semibold text-lime-foreground">
                  Add your first client
                </button>
              )
            }
          >
            Add a client (first name or initials), then send them their check-in link from their profile.
          </EmptyState>
        ) : (
          <div className="border-t border-border">
            {clients.map(client => (
              <RosterRow key={client.id} client={client} />
            ))}
          </div>
        )}
        {clients.some(client => client.isSample) && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3">
            <span className="text-xs text-soft">Ready to use your own roster? Remove the example clients.</span>
            <button type="button" onClick={() => window.confirm("Remove all Sample data? This cannot be undone.") && startFresh.mutate()} disabled={startFresh.isPending} className="tap flex items-center gap-1.5 text-sm font-semibold text-warn hover:text-foreground">
              <RotateCcw className="h-3.5 w-3.5" /> {startFresh.isPending ? "Removing…" : "Start fresh"}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
