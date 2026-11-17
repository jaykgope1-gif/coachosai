import { ImportClients } from "@/components/coach/ImportClients";
import { StatusPill } from "@/components/coach/StatusPill";
import { useCoach } from "@/hooks/useCoach";
import { initials, relativeDays } from "@/lib/format";
import { LIVE_QUERY_OPTIONS, trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import type { ClientSummary } from "@shared/coach";
import { BETA_DATA_NOTICE } from "@shared/const";
import { AlertTriangle, ArrowRight, CalendarCheck, CircleAlert, Download, FileUp, Plus, Sparkles, Users, RotateCcw } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useLocation } from "wouter";

function MetricCard({
  label,
  value,
  hint,
  tone = "neutral",
}: {
  label: string;
  value: string;
  hint: string;
  tone?: "neutral" | "danger" | "warn" | "lime";
}) {
  const toneClass = {
    neutral: "text-foreground",
    danger: "text-danger",
    warn: "text-warn",
    lime: "text-lime",
  }[tone];
  return (
    <div className="card-surface p-4">
      <div className="label-caps">{label}</div>
      <div className={cn("tnum mt-2 text-3xl font-semibold", toneClass)}>{value}</div>
      <div className="mt-1 text-xs text-soft">{hint}</div>
    </div>
  );
}

function AlertRow({ client }: { client: ClientSummary }) {
  const [, navigate] = useLocation();
  const atRisk = client.status === "at_risk";
  return (
    <button
      type="button"
      onClick={() => navigate(`/clients/${client.id}`)}
      className="group flex w-full items-center gap-3 border-t border-border px-4 py-3 text-left transition-colors first:border-t-0 hover:bg-white/4"
    >
      <span
        className={cn(
          "flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
          atRisk ? "bg-danger/15 text-danger" : "bg-warn/15 text-warn"
        )}
      >
        {initials(client.name)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold">{client.name}</span>
          <StatusPill status={client.status} />
        </span>
        <span className="mt-0.5 block truncate text-xs text-soft">{client.statusReason}</span>
      </span>
      <ArrowRight className="h-4 w-4 shrink-0 text-soft transition-transform group-hover:translate-x-0.5" />
    </button>
  );
}

function RosterRow({ client }: { client: ClientSummary }) {
  const [, navigate] = useLocation();
  return (
    <button
      type="button"
      onClick={() => navigate(`/clients/${client.id}`)}
      className="group flex w-full items-center gap-3 border-t border-border px-4 py-3.5 text-left transition-colors first:border-t-0 hover:bg-white/4 sm:gap-4"
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-semibold">
        {initials(client.name)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="truncate text-sm font-semibold">{client.name}</span>
          {client.unreadCheckIns > 0 && (
            <span className="rounded-full bg-lime-soft px-1.5 py-px text-[10px] font-bold text-lime">
              {client.unreadCheckIns} new
            </span>
          )}
        </span>
        <span className="mt-0.5 block truncate text-xs text-soft">
          {client.goal} · {client.experienceLevel} · {client.daysPerWeek}×/week
        </span>
      </span>
      <span className="hidden shrink-0 text-right sm:block">
        <span className="tnum block text-sm font-semibold">{client.weeklyAdherence}%</span>
        <span className="block text-[11px] text-soft">adherence</span>
      </span>
      <span className="hidden w-24 shrink-0 text-right text-xs text-soft md:block">
        {relativeDays(client.lastCheckInAt)}
      </span>
      <StatusPill status={client.status} className="shrink-0" />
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
      detail: "Open the client → Copy check-in link, and send it to them. Their answers arrive in Check-ins with an AI summary.",
    },
    {
      done: false,
      title: "Build a program draft",
      detail: "Open the client → Build a program. It's an AI draft for you to review and edit before you send anything.",
    },
    { done: false, title: "Share their training log link", detail: "Open the client → Copy training log link, so they can log weight and lifts." },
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
        <button type="button" onClick={hide} className="text-xs font-semibold text-soft hover:text-foreground">
          Hide this
        </button>
      </div>
      <ol className="mt-3 space-y-2.5">
        {steps.map((step, index) => (
          <li key={step.title} className="flex gap-3">
            <span
              className={cn(
                "flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold",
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
  const utils = trpc.useUtils();
  const [showAdd, setShowAdd] = useState(false);
  // Contact details are optional and hidden unless the coach asks for them: first names or initials are enough.
  const [showAddContact, setShowAddContact] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const emptyForm = { name: "", email: "", phone: "", goal: "", experienceLevel: "Beginner", daysPerWeek: 3, equipment: "", injuriesNotes: "" };
  const [form, setForm] = useState(emptyForm);
  const createClient = trpc.clients.create.useMutation({
    onSuccess: result => {
      toast.success("Client added.");
      setShowAdd(false);
      setShowAddContact(false);
      setForm(emptyForm);
      clientsQuery.refetch();
      navigate(`/clients/${result.id}`);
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
      <div className="space-y-4">
        <div className="shimmer h-28 rounded-2xl" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[0, 1, 2, 3].map(index => (
            <div key={index} className="shimmer h-24 rounded-2xl" />
          ))}
        </div>
        <div className="shimmer h-64 rounded-2xl" />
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
  const atRisk = clients.filter(client => client.status === "at_risk");
  const needsAttention = clients.filter(client => client.status === "needs_attention");
  const alerts = [...atRisk, ...needsAttention];
  const avgAdherence =
    clients.length > 0
      ? Math.round(
          clients.reduce((total, client) => total + client.weeklyAdherence, 0) / clients.length
        )
      : 0;
  const firstName = coach?.name?.split(" ")[0] ?? "Coach";

  return (
    <div className="space-y-6">
      <header className="animate-rise">
        <div className="pulse-rule mb-4" />
        <h1 className="text-2xl font-semibold sm:text-[28px]">
          {clients.length} {clients.length === 1 ? "client" : "clients"}.{" "}
          {alerts.length === 0 ? (
            <span className="text-lime">Everyone is on track.</span>
          ) : (
            <span className="text-danger">
              {alerts.length} {alerts.length === 1 ? "needs" : "need"} attention.
            </span>
          )}
        </h1>
        <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-soft">
          <span>Good to see you, {firstName}.</span>
          {clients.some(client => client.isSample) && (
            <>
              <span className="rounded-full border border-border px-2 py-0.5 text-[11px] font-semibold">Sample data</span>
              <span className="text-[11px]">Example clients for the beta — not real people or results.</span>
            </>
          )}
        </p>
      </header>

      {clients.length > 0 && (
        <button
          type="button"
          onClick={() => navigate("/this-week")}
          className="card-surface animate-rise group flex w-full items-center gap-3 border-lime/30 p-4 text-left transition-colors hover:bg-white/4"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-lime-soft text-lime">
            <CalendarCheck className="h-4.5 w-4.5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold">Your week, sorted</span>
            <span className="block text-xs text-soft">Who needs you this week, why, and what to do: start here every Monday.</span>
          </span>
          <ArrowRight className="h-4 w-4 shrink-0 text-soft transition-transform group-hover:translate-x-0.5" />
        </button>
      )}

      <FirstSteps clients={clients} />

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricCard
          label="At risk"
          value={String(atRisk.length)}
          hint={atRisk.length ? "Gone quiet or missing check-ins" : "Nobody has drifted"}
          tone={atRisk.length ? "danger" : "lime"}
        />
        <MetricCard
          label="Needs attention"
          value={String(needsAttention.length)}
          hint="Flagged or falling behind"
          tone={needsAttention.length ? "warn" : "neutral"}
        />
        <MetricCard
          label="On track"
          value={String(clients.length - alerts.length)}
          hint="Trainings and check-ins landing"
          tone="lime"
        />
        <MetricCard
          label="Avg adherence"
          value={`${avgAdherence}%`}
          hint="Sessions completed vs planned"
          tone="neutral"
        />
      </section>

      <section className="card-surface animate-rise overflow-hidden">
        <div className="flex items-center gap-2 px-4 pt-4 pb-3">
          <AlertTriangle className="h-4 w-4 text-danger" />
          <h2 className="text-sm font-semibold">At-risk clients</h2>
          <span className="text-xs text-soft">
            {alerts.length === 0
              ? "Nobody is drifting right now"
              : `${alerts.length} to review`}
          </span>
        </div>
        {alerts.length === 0 ? (
          <div className="flex items-center gap-3 border-t border-border px-4 py-5">
            <CircleAlert className="h-4 w-4 text-lime" />
            <p className="text-sm text-soft">
              Every client has checked in recently and is hitting their sessions.
            </p>
          </div>
        ) : (
          <div className="border-t border-border">
            {alerts.map(client => (
              <AlertRow key={client.id} client={client} />
            ))}
          </div>
        )}
      </section>

      <section className="card-surface animate-rise overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-4 pb-3">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-soft" />
            <h2 className="text-sm font-semibold">Your roster</h2>
          </div>
          <button
            type="button"
            onClick={() => navigate("/program-builder")}
            className="flex items-center gap-1.5 rounded-xl border border-lime/40 bg-lime-soft px-3 py-1.5 text-xs font-semibold text-lime transition-colors hover:bg-lime/20"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Build a program
          </button>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => { setShowImport(value => !value); setShowAdd(false); }} className="flex items-center gap-1.5 rounded-xl border border-border px-3 py-1.5 text-xs font-semibold text-soft transition-colors hover:text-foreground">
              <FileUp className="h-3.5 w-3.5" /> Import CSV
            </button>
            <button type="button" onClick={() => { setShowAdd(value => !value); setShowImport(false); }} className="flex items-center gap-1.5 rounded-xl border border-border px-3 py-1.5 text-xs font-semibold text-soft transition-colors hover:text-foreground">
              <Plus className="h-3.5 w-3.5" /> Add client
            </button>
          </div>
        </div>

        {showImport && (
          <ImportClients
            existingNames={clients.map(client => client.name)}
            onClose={() => setShowImport(false)}
            onImported={() => {
              clientsQuery.refetch();
              void utils.attention.week.invalidate();
            }}
          />
        )}

        {showAdd && (
          <form className="border-t border-border bg-white/3 p-4" onSubmit={event => { event.preventDefault(); createClient.mutate(form); }}>
            <p className="mb-4 rounded-xl border border-lime/25 bg-lime-soft px-3 py-2 text-xs leading-relaxed text-soft">
              {BETA_DATA_NOTICE}
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              {([
                ["name", "First name or initials", "e.g. Alex M."],
                ...(showAddContact
                  ? ([
                      ["email", "Email (optional)", "Only if you need it"],
                      ["phone", "Phone for WhatsApp (optional)", "+44 7700 900123 (with country code)"],
                    ] as const)
                  : []),
                ["goal", "Goal", "Build strength"],
                ["equipment", "Equipment", "Full gym"],
                ["injuriesNotes", "Injuries / notes", "None reported"],
              ] as const).map(([key, label, placeholder]) => (
                <div key={key} className={key === "injuriesNotes" ? "sm:col-span-2" : ""}>
                  <label className="label-caps" htmlFor={`add-${key}`}>{label}</label>
                  <input id={`add-${key}`} className="field mt-1.5" placeholder={placeholder} required={key !== "injuriesNotes" && key !== "email" && key !== "phone"} type={key === "email" ? "email" : key === "phone" ? "tel" : "text"} value={form[key]} onChange={event => setForm(current => ({ ...current, [key]: event.target.value }))} />
                </div>
              ))}
              <div>
                <label className="label-caps" htmlFor="add-level">Experience</label>
                <select id="add-level" className="field mt-1.5" value={form.experienceLevel} onChange={event => setForm(current => ({ ...current, experienceLevel: event.target.value }))}>{["Beginner", "Intermediate", "Advanced"].map(level => <option key={level}>{level}</option>)}</select>
              </div>
              <div>
                <label className="label-caps" htmlFor="add-days">Days / week</label>
                <select id="add-days" className="field mt-1.5" value={form.daysPerWeek} onChange={event => setForm(current => ({ ...current, daysPerWeek: Number(event.target.value) }))}>{[1, 2, 3, 4, 5, 6, 7].map(days => <option key={days} value={days}>{days}</option>)}</select>
              </div>
            </div>
            {!showAddContact && (
              <button type="button" onClick={() => setShowAddContact(true)} className="mt-3 text-xs font-semibold text-soft hover:text-foreground">
                + Add contact details (optional: email, phone for WhatsApp reminders)
              </button>
            )}
            <div className="mt-3 flex justify-end gap-2"><button type="button" onClick={() => setShowAdd(false)} className="rounded-xl border border-border px-3 py-2 text-xs font-semibold text-soft">Cancel</button><button type="submit" disabled={createClient.isPending} className="rounded-xl bg-lime px-3.5 py-2 text-xs font-semibold text-lime-foreground">{createClient.isPending ? "Adding…" : "Add client"}</button></div>
          </form>
        )}

        {clients.length === 0 ? (
          <div className="border-t border-border px-4 py-8 text-center">
            <p className="text-sm font-semibold">No clients yet</p>
            <p className="mt-1 text-sm text-soft">
              Click <strong className="text-foreground">Add client</strong> above to add your first one. Use a first name or
              initials only.
            </p>
          </div>
        ) : (
          <div className="border-t border-border">
            {clients.map(client => (
              <RosterRow key={client.id} client={client} />
            ))}
          </div>
        )}
        {clients.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3">
            <span className="text-xs text-soft">Your data is yours: clients, check-ins, logs, programs and notes as CSV files.</span>
            <a href="/api/export" download className="flex items-center gap-1.5 text-xs font-semibold text-soft hover:text-foreground">
              <Download className="h-3.5 w-3.5" /> Export all data (.zip)
            </a>
          </div>
        )}
        {clients.some(client => client.isSample) && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3">
            <span className="text-xs text-soft">Ready to use your own roster? Remove the example clients.</span>
            <button type="button" onClick={() => window.confirm("Remove all Sample data? This cannot be undone.") && startFresh.mutate()} disabled={startFresh.isPending} className="flex items-center gap-1.5 text-xs font-semibold text-warn hover:text-foreground">
              <RotateCcw className="h-3.5 w-3.5" /> {startFresh.isPending ? "Removing…" : "Start fresh"}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
