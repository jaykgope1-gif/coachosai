import { ProgressChart } from "@/components/coach/ProgressChart";
import { ProgressPhotos } from "@/components/coach/ProgressPhotos";
import { PlannedVsDone } from "@/components/coach/PlannedVsDone";
import { LiftForm, SessionForm, WeighInForm } from "@/components/coach/CoachLogForms";
import { ReminderButton } from "@/components/coach/ReminderButton";
import { BETA_DATA_NOTICE } from "@shared/const";
import { StatusPill } from "@/components/coach/StatusPill";
import { flagLabel, relativeDays, shortDate } from "@/lib/format";
import { LIVE_QUERY_OPTIONS, trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { OUTCOME_LABEL } from "@shared/attention";
import {
  ArrowLeft,
  ArrowRight,
  CalendarCheck,
  CheckCircle2,
  ClipboardList,
  Dumbbell,
  Link2,
  NotebookPen,
  Pencil,
  Scale,
  Target,
  Trash2,
  Wand2,
  XCircle,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Link, useLocation } from "wouter";

function Card({
  title,
  icon: Icon,
  action,
  children,
}: {
  title: string;
  icon: React.ElementType;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="card-surface animate-rise overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-4 pb-3">
        <div className="flex items-center gap-2">
          <Icon className="h-4 w-4 text-soft" />
          <h2 className="text-sm font-semibold">{title}</h2>
        </div>
        {action}
      </div>
      <div className="border-t border-border">{children}</div>
    </section>
  );
}

/** What the coach did for this client in past "This week" queues: their own record. */
function WeeklyActionsCard({ clientId }: { clientId: number }) {
  const historyQuery = trpc.attention.history.useQuery({ clientId });
  const history = historyQuery.data ?? [];
  return (
    <Card title="Your weekly actions" icon={CalendarCheck}>
      {historyQuery.isLoading ? (
        <div className="px-4 py-4">
          <div className="shimmer h-10 rounded-xl" />
        </div>
      ) : history.length === 0 ? (
        <p className="px-4 py-4 text-sm text-soft">
          Nothing yet. When this client is in your <Link href="/this-week" className="font-semibold text-foreground hover:text-lime">This week</Link> list,
          what you mark there is kept here.
        </p>
      ) : (
        <ol className="divide-y divide-border">
          {history.map(entry => (
            <li key={entry.id} className="px-4 py-3">
              <div className="flex items-center justify-between gap-3 text-sm">
                <span className="font-medium">{OUTCOME_LABEL[entry.outcome]}</span>
                <span className="text-xs text-soft">{shortDate(entry.at)}</span>
              </div>
              {entry.note && <p className="mt-1 text-sm text-soft-light">{entry.note}</p>}
              {entry.signals.length > 0 && <p className="mt-1 text-xs text-soft">Why: {entry.signals.join(", ")}</p>}
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

/** Permanent client deletion, confirmed by typing the client's name. */
function DeleteClientCard({ clientId, clientName }: { clientId: number; clientName: string }) {
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState("");
  const deleteClient = trpc.clients.delete.useMutation({
    onSuccess: async () => {
      toast.success(`${clientName} and all their data were permanently deleted.`);
      await utils.clients.list.invalidate();
      await utils.checkIns.inbox.invalidate();
      navigate("/dashboard", { replace: true });
    },
    onError: error => toast.error(error.message),
  });
  const matches = typed.trim().toLowerCase() === clientName.trim().toLowerCase();

  return (
    <section className="card-surface animate-rise border-danger/40 p-4">
      <div className="flex items-center gap-2">
        <Trash2 className="h-4 w-4 text-danger" />
        <h2 className="text-sm font-semibold text-danger">Delete client</h2>
      </div>
      <p className="mt-2 text-xs leading-relaxed text-soft">
        Permanently deletes {clientName} with their check-ins, programs, coach notes, training logs and progress photos. Their
        links stop working at once. This can't be undone.
      </p>
      {!confirming ? (
        <button type="button" onClick={() => setConfirming(true)} className="mt-3 rounded-xl border border-danger/50 px-3 py-2 text-xs font-semibold text-danger hover:bg-danger/10">
          Delete this client…
        </button>
      ) : (
        <form
          className="mt-3 space-y-2"
          onSubmit={event => {
            event.preventDefault();
            deleteClient.mutate({ clientId, confirmName: typed });
          }}
        >
          <label className="block">
            <span className="label-caps">Type "{clientName}" to confirm</span>
            <input className="field mt-1.5" autoComplete="off" value={typed} onChange={event => setTyped(event.target.value)} />
          </label>
          <div className="flex gap-2">
            <button type="button" onClick={() => { setConfirming(false); setTyped(""); }} className="rounded-xl border border-border px-3 py-2 text-xs font-semibold text-soft">
              Cancel
            </button>
            <button type="submit" disabled={!matches || deleteClient.isPending} className="rounded-xl bg-danger px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">
              {deleteClient.isPending ? "Deleting…" : "Permanently delete"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

const PROFILE_TABS = [
  { key: "overview", label: "Overview" },
  { key: "training", label: "Training" },
  { key: "check-ins", label: "Check-ins" },
  { key: "notes", label: "Notes" },
] as const;
type ProfileTab = (typeof PROFILE_TABS)[number]["key"];

/** The tab lives in the address (#training), so Back, refresh and shared links keep it. */
function tabFromHash(): ProfileTab {
  const hash = window.location.hash.replace("#", "");
  return PROFILE_TABS.some(item => item.key === hash) ? (hash as ProfileTab) : "overview";
}

export default function ClientProfile({ clientId }: { clientId: number }) {
  const [tab, setTab] = useState<ProfileTab>(tabFromHash);
  useEffect(() => {
    const onHash = () => setTab(tabFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  const chooseTab = (next: ProfileTab) => {
    setTab(next);
    window.history.replaceState(null, "", next === "overview" ? window.location.pathname : `#${next}`);
  };
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();
  const detailQuery = trpc.clients.detail.useQuery(
    { clientId },
    { enabled: Number.isFinite(clientId), ...LIVE_QUERY_OPTIONS }
  );
  const [notes, setNotes] = useState("");
  const [notesDirty, setNotesDirty] = useState(false);
  const [editing, setEditing] = useState(false);
  // Which coach log form is open: a weigh-in, a lift or a session, new (no id) or an edit.
  const [logForm, setLogForm] = useState<{ kind: "weigh" | "lift" | "session"; id?: number } | null>(null);
  // Contact details are optional and hidden unless the coach chooses to show them.
  const [showContact, setShowContact] = useState(false);
  const [editForm, setEditForm] = useState({ name: "", email: "", phone: "", goal: "", experienceLevel: "Beginner", daysPerWeek: 3, equipment: "", injuriesNotes: "", focusLift: "" });

  useEffect(() => {
    // Don't overwrite the form while the coach is editing; the profile refreshes every minute.
    if (detailQuery.data && !notesDirty && !editing) {
      setNotes(detailQuery.data.notes);
      setEditForm({ name: detailQuery.data.name, email: detailQuery.data.email ?? "", phone: detailQuery.data.phone ?? "", goal: detailQuery.data.goal, experienceLevel: detailQuery.data.experienceLevel, daysPerWeek: detailQuery.data.daysPerWeek, equipment: detailQuery.data.equipment, injuriesNotes: detailQuery.data.injuriesNotes, focusLift: detailQuery.data.focusLift === "Key lift" ? "" : detailQuery.data.focusLift });
    }
  }, [detailQuery.data, notesDirty, editing]);

  const deleteLog = trpc.clients.deleteLog.useMutation({
    onSuccess: () => {
      detailQuery.refetch();
      toast.success("Log entry deleted.");
    },
    onError: error => toast.error(error.message),
  });

  const updateClient = trpc.clients.update.useMutation({
    onSuccess: () => { setEditing(false); detailQuery.refetch(); toast.success("Client details updated."); },
    onError: error => toast.error(error.message),
  });

  const saveNotes = trpc.clients.saveNotes.useMutation({
    onSuccess: () => {
      setNotesDirty(false);
      utils.clients.detail.invalidate({ clientId });
      toast.success("Coach notes saved.");
    },
    onError: error => toast.error(error.message),
  });

  const rotateCheckInLink = trpc.clients.rotateCheckInLink.useMutation({
    onSuccess: () => {
      detailQuery.refetch();
      toast.success("Old check-in and training log links revoked; new links created.");
    },
    onError: error => toast.error(error.message),
  });

  const revokeProgramShare = trpc.programs.revokeShare.useMutation({
    onSuccess: () => {
      detailQuery.refetch();
      toast.success("The old program link no longer works. The program is still assigned.");
    },
    onError: error => toast.error(error.message),
  });

  const saveTemplate = trpc.templates.save.useMutation({
    onSuccess: template => {
      void utils.templates.list.invalidate();
      toast.success(`Saved as template "${template.name}". Use it from the Program Builder for any client.`);
    },
    onError: error => toast.error(error.message),
  });

  const deleteSession = trpc.coachLogs.deleteSession.useMutation({
    onSuccess: () => {
      detailQuery.refetch();
      toast.success("Session deleted.");
    },
    onError: error => toast.error(error.message),
  });

  const newProgramShare = trpc.programs.newShareLink.useMutation({
    onSuccess: () => {
      detailQuery.refetch();
      toast.success("New program link ready to copy.");
    },
    onError: error => toast.error(error.message),
  });

  if (detailQuery.isLoading) {
    return (
      <div className="space-y-4">
        <div className="shimmer h-32 rounded-2xl" />
        <div className="shimmer h-80 rounded-2xl" />
      </div>
    );
  }

  if (detailQuery.error || !detailQuery.data) {
    return (
      <div className="card-surface p-6">
        <h1 className="text-base font-semibold">Client not found</h1>
        <p className="mt-1 text-sm text-soft">
          {detailQuery.error?.message ?? "That client is not on your roster."}
        </p>
        <button
          type="button"
          onClick={() => navigate("/dashboard")}
          className="mt-4 rounded-xl bg-lime px-4 py-2 text-sm font-semibold text-lime-foreground"
        >
          Back to the roster
        </button>
      </div>
    );
  }

  const client = detailQuery.data;
  const latestCheckIn = client.checkIns[0] ?? null;
  const checkInLink = `${window.location.origin}/check-in/${client.checkInToken}`;
  const logLink = `${window.location.origin}/log/${client.checkInToken}`;

  const copyLink = async (link: string, label: string) => {
    try {
      await navigator.clipboard.writeText(link);
      toast.success(`${label} copied.`);
    } catch {
      toast.error("Could not copy automatically — select the link and copy it.");
    }
  };
  const copyCheckInLink = () => copyLink(checkInLink, "Check-in link");
  const assignedLink = client.assignedProgram?.shareToken ? `${window.location.origin}/program/${client.assignedProgram.shareToken}` : null;
  const copyAssignedLink = async () => {
    if (!assignedLink) return;
    try { await navigator.clipboard.writeText(assignedLink); toast.success("Program link copied."); } catch { toast.error("Could not copy the program link."); }
  };

  return (
    <div className="space-y-5">
      <Link
        href="/dashboard"
        className="tap gap-1.5 text-xs font-semibold text-soft transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Clients
      </Link>

      <header className="card-surface animate-rise p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl font-semibold sm:text-2xl">{client.name}</h1>
              <StatusPill status={client.status} title={client.statusReason} />
            </div>
            <p className="mt-1.5 text-sm text-soft">
              {client.goal} · {client.experienceLevel} · {client.daysPerWeek} sessions/week
            </p>
            {(client.email || client.phone) && (
              <button type="button" onClick={() => setShowContact(value => !value)} className="mt-1 text-xs text-soft hover:text-foreground">
                {showContact ? [client.email, client.phone].filter(Boolean).join(" · ") + " · hide" : "Contact details on file · show"}
              </button>
            )}
            {client.checkInOverdue && (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="text-xs text-warn">
                  {client.daysSinceCheckIn === null ? "No check-in yet." : `Check-in overdue (${client.daysSinceCheckIn} days).`}
                </span>
                <ReminderButton clientName={client.name} phone={client.phone} checkInToken={client.checkInToken} />
              </div>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => navigate(`/program-builder/${client.id}`)}
              className="flex items-center gap-1.5 rounded-xl bg-lime px-3.5 py-2 text-xs font-semibold text-lime-foreground transition-opacity hover:opacity-90"
            >
              <Wand2 className="h-3.5 w-3.5" />
              Build a program
            </button>
            <button type="button" onClick={() => setEditing(value => !value)} className="flex items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-xs font-semibold text-soft transition-colors hover:text-foreground">
              <Pencil className="h-3.5 w-3.5" /> Edit client
            </button>
          </div>
        </div>

        {editing && (
          <form className="mt-4 border-t border-border pt-4" onSubmit={event => { event.preventDefault(); updateClient.mutate({ clientId: client.id, data: { ...editForm, focusLift: editForm.focusLift.trim() || undefined } }); }}>
            <p className="mb-3 rounded-xl border border-lime/25 bg-lime-soft px-3 py-2 text-xs leading-relaxed text-soft">{BETA_DATA_NOTICE}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {(["name", ...(showContact ? (["email", "phone"] as const) : []), "goal", "equipment", "focusLift", "injuriesNotes"] as const).map(key => (
                <label key={key} className={key === "injuriesNotes" ? "sm:col-span-2" : ""}>
                  <span className="label-caps">{key === "injuriesNotes" ? "Injuries / notes" : key === "focusLift" ? "Key lift (feeds the progress chart)" : key === "name" ? "First name or initials" : key === "email" ? "Email (optional)" : key === "phone" ? "Phone for WhatsApp (optional)" : key}</span>
                  <input className="field mt-1.5" type={key === "email" ? "email" : key === "phone" ? "tel" : "text"} placeholder={key === "focusLift" ? "e.g. Back squat" : key === "phone" ? "+44 7700 900123 (with country code)" : undefined} value={editForm[key]} onChange={event => setEditForm(current => ({ ...current, [key]: event.target.value }))} />
                </label>
              ))}
              <label><span className="label-caps">Experience</span><select className="field mt-1.5" value={editForm.experienceLevel} onChange={event => setEditForm(current => ({ ...current, experienceLevel: event.target.value }))}>{["Beginner", "Intermediate", "Advanced"].map(level => <option key={level}>{level}</option>)}</select></label>
              <label><span className="label-caps">Days / week</span><select className="field mt-1.5" value={editForm.daysPerWeek} onChange={event => setEditForm(current => ({ ...current, daysPerWeek: Number(event.target.value) }))}>{[1, 2, 3, 4, 5, 6, 7].map(days => <option key={days} value={days}>{days}</option>)}</select></label>
            </div>
            {!showContact && (
              <button type="button" onClick={() => setShowContact(true)} className="mt-3 text-xs font-semibold text-soft hover:text-foreground">
                {editForm.email || editForm.phone ? "Show contact details" : "+ Add contact details (optional: email, phone for WhatsApp)"}
              </button>
            )}
            <div className="mt-3 flex justify-end gap-2"><button type="button" onClick={() => setEditing(false)} className="rounded-xl border border-border px-3 py-2 text-xs font-semibold text-soft">Cancel</button><button type="submit" disabled={updateClient.isPending} className="rounded-xl bg-lime px-3.5 py-2 text-xs font-semibold text-lime-foreground">{updateClient.isPending ? "Saving…" : "Save client"}</button></div>
          </form>
        )}

        <div className="mt-4 grid grid-cols-2 gap-3 border-t border-border pt-4 sm:grid-cols-5">
          {[
            { label: "Adherence", value: `${client.weeklyAdherence}%` },
            { label: "Sessions done", value: `${client.sessionsCompleted}/${client.sessionsPlanned}` },
            { label: "Last check-in", value: relativeDays(client.lastCheckInAt) },
            { label: "Last logged", value: client.lastLoggedOn ? relativeDays(client.lastLoggedOn) : "Never" },
            {
              label: client.focusLift,
              value: client.latestFocusLiftKg !== null ? `${client.latestFocusLiftKg} kg` : "—",
            },
          ].map(stat => (
            <div key={stat.label}>
              <div className="label-caps truncate">{stat.label}</div>
              <div className="tnum mt-1 text-base font-semibold">{stat.value}</div>
            </div>
          ))}
        </div>
        <p className="mt-3 rounded-xl bg-white/4 px-3 py-2 text-xs text-soft">
          <span className="font-semibold text-foreground">Why:</span> {client.statusReason}
        </p>
      </header>

      <nav className="sticky top-[61px] z-20 -mx-4 bg-background/92 px-4 py-2 backdrop-blur sm:mx-0 sm:px-0 lg:top-0" aria-label="Client sections">
        <div role="tablist" className="grid grid-cols-4 gap-1 rounded-2xl border border-border bg-white/4 p-1">
          {PROFILE_TABS.map(item => (
            <button
              key={item.key}
              type="button"
              role="tab"
              id={`tab-${item.key}`}
              aria-selected={tab === item.key}
              aria-controls={`panel-${item.key}`}
              onClick={() => chooseTab(item.key)}
              className={cn(
                "flex min-h-11 items-center justify-center rounded-xl px-1 text-[13px] font-semibold whitespace-nowrap transition-colors sm:px-4 sm:text-sm",
                tab === item.key ? "bg-lime text-lime-foreground" : "text-soft hover:text-foreground"
              )}
            >
              {item.label}
              {item.key === "check-ins" && client.unreadCheckIns > 0 && (
                <span className="ml-1 rounded-full bg-danger px-1.5 py-px text-[10px] font-bold text-white" aria-label={`${client.unreadCheckIns} unread`}>
                  {client.unreadCheckIns}
                </span>
              )}
            </button>
          ))}
        </div>
      </nav>

      {tab === "overview" && (
        <div role="tabpanel" id="panel-overview" aria-labelledby="tab-overview" className="grid gap-5 lg:grid-cols-3">
          <div className="space-y-5 lg:col-span-2">
            <Card title="Status" icon={CalendarCheck} action={<StatusPill status={client.status} />}>
              <div className="px-4 py-4">
                {client.signals.length > 0 ? (
                  <ul className="space-y-1.5" aria-label="Reasons">
                    {client.signals.map(signal => (
                      <li key={signal.code} className="flex gap-2 text-sm">
                        <span
                          className={cn("mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full", signal.severity === "high" ? "bg-danger" : signal.severity === "medium" ? "bg-warn" : "bg-soft")}
                          aria-hidden="true"
                        />
                        <span className="min-w-0">
                          <span className="font-medium">{signal.title}</span>
                          <span className="text-soft"> · {signal.evidence}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-soft">{client.statusReason}. Nothing needs you for this client right now.</p>
                )}
                <Link href="/this-week" className="mt-3 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-lime">
                  Open This week <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </Card>

            {client.plannedVsDone && (
              <Card title="Program vs logged" icon={CalendarCheck}>
                <div className="px-4 py-4">
                  <PlannedVsDone data={client.plannedVsDone} />
                  <p className="mt-3 text-[11px] text-soft">
                    A logged day counts for the program day it shares the most exercises with. Weeks run Monday to Sunday.
                  </p>
                </div>
              </Card>
            )}

            <Card
              title="Latest check-in"
              icon={ClipboardList}
              action={
                client.checkIns.length > 0 && (
                  <button type="button" onClick={() => chooseTab("check-ins")} className="min-h-11 text-xs font-semibold text-soft hover:text-foreground">
                    All {client.checkIns.length} check-ins
                  </button>
                )
              }
            >
              {latestCheckIn ? (
                <div className="px-4 py-4">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-medium">{shortDate(latestCheckIn.submittedAt)}</span>
                    <span className="text-xs text-soft">{relativeDays(latestCheckIn.submittedAt)}</span>
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                        latestCheckIn.summaryPending || latestCheckIn.flag === "attention" ? "bg-warn/12 text-warn" : "bg-lime-soft text-lime"
                      )}
                    >
                      {latestCheckIn.summaryPending ? "Summary pending" : flagLabel(latestCheckIn.flag)}
                    </span>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-soft-light">
                    {latestCheckIn.summaryPending ? "AI summary pending. Open Check-ins to read the answers or retry the summary." : latestCheckIn.summary}
                  </p>
                </div>
              ) : (
                <p className="px-4 py-5 text-sm text-soft">No check-ins yet. Send them their check-in link below.</p>
              )}
            </Card>

            <WeeklyActionsCard clientId={client.id} />
          </div>

          <div className="space-y-5">
            <Card title="Goals and training brief" icon={Target}>
              <dl className="divide-y divide-border">
                {[
                  { term: "Goal", detail: client.goal },
                  { term: "Experience", detail: client.experienceLevel },
                  { term: "Sessions per week", detail: `${client.daysPerWeek}` },
                  { term: "Equipment", detail: client.equipment },
                  { term: "Tracking", detail: `${client.focusLift} and body weight` },
                  {
                    term: "Body weight",
                    detail:
                      client.latestBodyweightKg !== null
                        ? `${client.latestBodyweightKg} kg (latest log)`
                        : client.startWeightKg > 0
                          ? `${client.startWeightKg} kg → ${client.currentWeightKg} kg`
                          : "Not logged yet",
                  },
                  { term: "Injuries / notes", detail: client.injuriesNotes || "None reported" },
                ].map(row => (
                  <div key={row.term} className="px-4 py-3">
                    <dt className="label-caps">{row.term}</dt>
                    <dd className="mt-1 text-sm text-soft-light">{row.detail}</dd>
                  </div>
                ))}
              </dl>
            </Card>

            <Card title="Client links" icon={Link2}>
              <div className="space-y-2 px-4 py-4">
                <p className="text-xs text-soft">Private links for {client.name.split(" ")[0]}: no login needed.</p>
                <button type="button" onClick={copyCheckInLink} className="flex min-h-11 w-full items-center gap-2 rounded-xl border border-border px-3 text-sm font-semibold text-soft hover:text-foreground">
                  <Link2 className="h-4 w-4" /> Copy check-in link
                </button>
                <button type="button" onClick={() => copyLink(logLink, "Training log link")} className="flex min-h-11 w-full items-center gap-2 rounded-xl border border-border px-3 text-sm font-semibold text-soft hover:text-foreground">
                  <Scale className="h-4 w-4" /> Copy training log link
                </button>
                <button
                  type="button"
                  onClick={() => window.confirm("Make new links? The old check-in and training log links stop working at once.") && rotateCheckInLink.mutate({ clientId: client.id })}
                  disabled={rotateCheckInLink.isPending}
                  className="flex min-h-11 w-full items-center gap-2 rounded-xl px-3 text-sm font-semibold text-soft hover:text-foreground disabled:opacity-60"
                >
                  {rotateCheckInLink.isPending ? "Making new links…" : "Revoke old links and make new ones"}
                </button>
              </div>
            </Card>
          </div>
        </div>
      )}

      {tab === "training" && (
        <div role="tabpanel" id="panel-training" aria-labelledby="tab-training" className="grid gap-5 lg:grid-cols-2">
          <div className="space-y-5">
            {client.assignedProgram && (
              <Card
                title="Assigned program"
                icon={Wand2}
                action={
                  <span className="flex items-center gap-3 text-xs text-soft">
                    Updated {relativeDays(client.assignedProgram.updatedAt)}
                    <button
                      type="button"
                      disabled={saveTemplate.isPending}
                      onClick={() => {
                        const name = window.prompt("Name this template", client.assignedProgram!.title);
                        if (name?.trim()) saveTemplate.mutate({ name: name.trim(), programId: client.assignedProgram!.id });
                      }}
                      className="font-semibold text-soft hover:text-foreground"
                    >
                      Save as template
                    </button>
                  </span>
                }
              >
                <div className="px-4 py-4">
                  <h3 className="text-sm font-semibold">{client.assignedProgram.title}</h3>
                  {client.assignedProgram.summary && (
                    <p className="mt-1 text-sm text-soft">{client.assignedProgram.summary}</p>
                  )}
                  {assignedLink && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button type="button" onClick={copyAssignedLink} className="rounded-xl border border-lime/40 bg-lime-soft px-3 py-2 text-xs font-semibold text-lime">Copy client link</button>
                      <a href={assignedLink} target="_blank" rel="noreferrer" className="rounded-xl border border-border px-3 py-2 text-xs font-semibold text-soft hover:text-foreground">Open read-only page</a>
                      <button type="button" onClick={() => revokeProgramShare.mutate({ programId: client.assignedProgram!.id })} disabled={revokeProgramShare.isPending} className="rounded-xl border border-danger/40 px-3 py-2 text-xs font-semibold text-danger disabled:opacity-60">{revokeProgramShare.isPending ? "Revoking…" : "Revoke link"}</button>
                    </div>
                  )}
                  {!assignedLink && (
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <span className="text-xs text-soft">No client link for this program.</span>
                      <button type="button" onClick={() => newProgramShare.mutate({ programId: client.assignedProgram!.id })} disabled={newProgramShare.isPending} className="rounded-xl border border-lime/40 bg-lime-soft px-3 py-2 text-xs font-semibold text-lime disabled:opacity-60">{newProgramShare.isPending ? "Creating…" : "Make a new client link"}</button>
                    </div>
                  )}
                  <div className="mt-3 space-y-2">
                    {client.assignedProgram.days.map(day => (
                      <details
                        key={day.id}
                        className="rounded-xl border border-border bg-white/3 px-3 py-2.5"
                      >
                        <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">
                          {day.day} — {day.focus}
                          <span className="ml-2 text-xs font-normal text-soft">
                            {day.exercises.length} exercises
                          </span>
                        </summary>
                        <ul className="mt-2.5 space-y-1.5">
                          {day.exercises.map(exercise => (
                            <li key={exercise.id} className="flex items-baseline gap-2 text-xs">
                              <span className="flex-1 truncate text-soft-light">
                                {exercise.name}
                              </span>
                              <span className="tnum shrink-0 font-semibold">
                                {exercise.sets} × {exercise.reps}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </details>
                    ))}
                  </div>
                </div>
              </Card>
            )}
            {!client.assignedProgram && (
              <div className="card-surface p-5 text-sm text-soft">
                No program assigned yet.{" "}
                <Link href={`/program-builder/${client.id}`} className="font-semibold text-lime">
                  Build one
                </Link>
              </div>
            )}
            <Card
              title="Progress"
              icon={Target}
              action={
                <span className="text-xs text-soft">
                  Body weight and {client.focusLift}, last {client.progress.length} weeks
                </span>
              }
            >
              <div className="px-4 py-4">
                {client.progress.length === 0 ? (
                  <p className="text-sm text-soft">
                    Nothing to chart yet. Share the client's link: their logged bodyweight and{" "}
                    {client.focusLift === "Key lift" ? "key lift (set it under Edit client)" : client.focusLift} appear here.
                  </p>
                ) : (
                  <ProgressChart points={client.progress} focusLift={client.focusLift} />
                )}
              </div>
            </Card>
            <Card
              title="Workout history"
              icon={Dumbbell}
              action={
                <button type="button" onClick={() => setLogForm({ kind: "session" })} className="text-xs font-semibold text-soft hover:text-foreground">
                  + Add session
                </button>
              }
            >
              {logForm?.kind === "session" && (
                <SessionForm
                  key={logForm.id ?? "new"}
                  client={client}
                  existing={client.sessions.find(session => session.id === logForm.id)}
                  onDone={() => {
                    setLogForm(null);
                    detailQuery.refetch();
                  }}
                />
              )}
              {client.sessions.length === 0 ? (
                <p className="px-4 py-5 text-sm text-soft">No sessions logged yet.</p>
              ) : (
                <ul>
                  {client.sessions.map(session => (
                    <li
                      key={session.id}
                      className="flex items-center gap-3 border-b border-border px-4 py-3 last:border-b-0"
                    >
                      {session.status === "completed" ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-lime" />
                      ) : (
                        <XCircle className="h-4 w-4 shrink-0 text-danger" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium">{session.name}</div>
                        <div className="truncate text-xs text-soft">
                          {[session.source === "coach" ? "added by you" : session.focus, session.note].filter(Boolean).join(" · ")}
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        {session.volumeKg > 0 && (
                          <div className="tnum text-sm font-semibold">
                            {session.volumeKg.toLocaleString()} kg
                          </div>
                        )}
                        <div className="text-[11px] text-soft">
                          {shortDate(session.performedAt)}
                          {session.status === "missed" ? " · missed" : ""}
                        </div>
                      </div>
                      {session.source === "coach" && (
                        <span className="flex shrink-0 gap-0.5">
                          <button type="button" aria-label="Edit session" onClick={() => setLogForm({ kind: "session", id: session.id })} className="rounded-lg p-1.5 text-soft hover:text-foreground">
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label="Delete session"
                            disabled={deleteSession.isPending}
                            onClick={() => window.confirm("Delete this session?") && deleteSession.mutate({ id: session.id })}
                            className="rounded-lg p-1.5 text-soft hover:text-danger disabled:opacity-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
          <div className="space-y-5">
            <Card
              title="Bodyweight log"
              icon={Scale}
              action={
                <button type="button" onClick={() => setLogForm({ kind: "weigh" })} className="text-xs font-semibold text-soft hover:text-foreground">
                  + Add weigh-in
                </button>
              }
            >
              {logForm?.kind === "weigh" && (
                <WeighInForm
                  key={logForm.id ?? "new"}
                  clientId={client.id}
                  existing={client.bodyweightLogs.find(entry => entry.id === logForm.id)}
                  onDone={() => {
                    setLogForm(null);
                    detailQuery.refetch();
                  }}
                />
              )}
              {client.bodyweightLogs.length === 0 ? (
                <p className="px-4 py-5 text-sm text-soft">No bodyweight logged yet.</p>
              ) : (
                <ul className="max-h-72 overflow-y-auto">
                  {client.bodyweightLogs.map(entry => (
                    <li key={entry.id} className="flex items-center gap-3 border-b border-border px-4 py-2.5 last:border-b-0">
                      <span className="flex-1 text-sm">
                        {shortDate(entry.loggedOn)}
                        {entry.enteredBy === "coach" && <span className="ml-2 text-[11px] text-soft">added by you</span>}
                      </span>
                      <span className="tnum text-sm font-semibold">{entry.weightKg} kg</span>
                      {entry.enteredBy === "coach" && (
                        <button type="button" aria-label="Edit weigh-in" onClick={() => setLogForm({ kind: "weigh", id: entry.id })} className="rounded-lg p-1.5 text-soft hover:text-foreground">
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label="Delete bodyweight entry"
                        disabled={deleteLog.isPending}
                        onClick={() => window.confirm("Delete this bodyweight entry?") && deleteLog.mutate({ kind: "bodyweight", id: entry.id })}
                        className="rounded-lg p-1.5 text-soft hover:text-danger disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card
              title="Lift log"
              icon={Dumbbell}
              action={
                <button type="button" onClick={() => setLogForm({ kind: "lift" })} className="text-xs font-semibold text-soft hover:text-foreground">
                  + Add lift
                </button>
              }
            >
              {logForm?.kind === "lift" && (
                <LiftForm
                  key={logForm.id ?? "new"}
                  clientId={client.id}
                  focusLift={client.focusLift}
                  existing={client.liftLogs.find(entry => entry.id === logForm.id)}
                  onDone={() => {
                    setLogForm(null);
                    detailQuery.refetch();
                  }}
                />
              )}
              {client.liftLogs.length === 0 ? (
                <p className="px-4 py-5 text-sm text-soft">No lifts logged yet.</p>
              ) : (
                <ul className="max-h-96 overflow-y-auto">
                  {client.liftLogs.map(entry => (
                    <li key={entry.id} className="flex items-center gap-3 border-b border-border px-4 py-2.5 last:border-b-0">
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium">{entry.exercise}</div>
                        <div className="truncate text-xs text-soft">
                          {shortDate(entry.loggedOn)}
                          {entry.note ? ` · ${entry.note}` : ""}
                          {entry.enteredBy === "coach" ? " · added by you" : ""}
                        </div>
                      </div>
                      <span className="tnum shrink-0 text-sm font-semibold">
                        {entry.sets}×{entry.reps} @ {entry.weightKg} kg
                      </span>
                      {entry.enteredBy === "coach" && (
                        <button type="button" aria-label="Edit lift entry" onClick={() => setLogForm({ kind: "lift", id: entry.id })} className="rounded-lg p-1.5 text-soft hover:text-foreground">
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label="Delete lift entry"
                        disabled={deleteLog.isPending}
                        onClick={() => window.confirm("Delete this lift entry?") && deleteLog.mutate({ kind: "lift", id: entry.id })}
                        className="rounded-lg p-1.5 text-soft hover:text-danger disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <ProgressPhotos clientId={client.id} />
          </div>
        </div>
      )}

      {tab === "check-ins" && (
        <div role="tabpanel" id="panel-check-ins" aria-labelledby="tab-check-ins" className="space-y-5">
          <Card
            title="Check-in history"
            icon={ClipboardList}
            action={<span className="text-xs text-soft">{client.checkIns.length} submissions</span>}
          >
            {client.checkIns.length === 0 ? (
              <p className="px-4 py-5 text-sm text-soft">No check-ins yet.</p>
            ) : (
              <ul>
                {client.checkIns.map(checkIn => (
                  <li key={checkIn.id} className="border-b border-border px-4 py-3.5 last:border-b-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium">
                        {shortDate(checkIn.submittedAt)}
                      </span>
                      <span className="text-xs text-soft">
                        {relativeDays(checkIn.submittedAt)}
                      </span>
                      {checkIn.summaryPending ? (
                        <span className="rounded-full bg-warn/12 px-2 py-0.5 text-[11px] font-semibold text-warn">
                          Summary pending
                        </span>
                      ) : checkIn.flag === "attention" ? (
                        <span className="rounded-full bg-warn/12 px-2 py-0.5 text-[11px] font-semibold text-warn">
                          {flagLabel(checkIn.flag)}
                        </span>
                      ) : (
                        <span className="rounded-full bg-lime-soft px-2 py-0.5 text-[11px] font-semibold text-lime">
                          {flagLabel(checkIn.flag)}
                        </span>
                      )}
                    </div>
                    <p className="mt-2 text-sm leading-relaxed whitespace-pre-line text-soft-light">
                      {checkIn.summaryPending
                        ? "AI summary pending. Open Check-ins to read the answers or retry the summary."
                        : checkIn.summary}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}

      {tab === "notes" && (
        <div role="tabpanel" id="panel-notes" aria-labelledby="tab-notes" className="space-y-5">
          <Card
            title="Coach notes"
            icon={NotebookPen}
            action={
              <span className="text-xs text-soft">
                {client.notesUpdatedAt
                  ? `Saved ${relativeDays(client.notesUpdatedAt)}`
                  : "Not saved yet"}
              </span>
            }
          >
            <div className="px-4 py-4">
              <textarea
                value={notes}
                onChange={event => {
                  setNotes(event.target.value);
                  setNotesDirty(true);
                }}
                rows={7}
                placeholder="What should you remember about this client before the next call?"
                className="field resize-y leading-relaxed"
              />
              <div className="mt-3 flex items-center justify-between gap-3">
                <span
                  className={cn(
                    "text-xs",
                    notesDirty ? "text-warn" : "text-soft"
                  )}
                >
                  {notesDirty ? "Unsaved changes" : "Up to date"}
                </span>
                <button
                  type="button"
                  disabled={!notesDirty || saveNotes.isPending}
                  onClick={() => saveNotes.mutate({ clientId: client.id, body: notes })}
                  className="rounded-xl bg-lime px-3.5 py-2 text-xs font-semibold text-lime-foreground transition-opacity hover:opacity-90 disabled:opacity-40"
                >
                  {saveNotes.isPending ? "Saving…" : "Save notes"}
                </button>
              </div>
            </div>
          </Card>
          <DeleteClientCard clientId={client.id} clientName={client.name} />
        </div>
      )}
    </div>
  );
}
