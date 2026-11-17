import { BrandMark } from "@/components/AppShell";
import { ClientPageHeader } from "@/components/ClientPageHeader";
import { LegalLinks } from "@/components/LegalLinks";
import { PhotoUpload } from "@/components/PhotoUpload";
import { shortDate } from "@/lib/format";
import { trpc } from "@/lib/trpc";
import type { BodyweightLog, LiftLog } from "@shared/coach";
import { Dumbbell, Loader2, Pencil, Scale, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Link } from "wouter";

const NOTE_REMINDER = "Training notes only. Please don't include phone numbers, emails, ID numbers or medical details.";

type LiftForm = { loggedOn: string; exercise: string; sets: string; reps: string; weightKg: string; note: string };

const emptyLift = (today: string): LiftForm => ({
  loggedOn: today,
  exercise: "",
  sets: "3",
  reps: "8",
  weightKg: "",
  note: "",
});

/** Turns a text box into a number, accepting a comma as the decimal mark ("82,5"). */
function toNumber(value: string): number {
  return Number(value.replace(",", ".").trim());
}

/** A history row on the client's page: bodyweight or a lift, newest first. */
type HistoryItem = { kind: "bodyweight"; entry: BodyweightLog } | { kind: "lift"; entry: LiftLog };

/**
 * Public, phone-first logging page behind the client's private link. Clients
 * add today's bodyweight and their lifts, see their last 30 days, and can fix
 * an entry for 24 hours.
 */
export default function ClientLog({ token }: { token: string }) {
  const utils = trpc.useUtils();
  const view = trpc.clientLogs.view.useQuery({ token }, { retry: false });
  const today = view.data?.today ?? "";

  const [weightDate, setWeightDate] = useState<string | null>(null);
  const [weight, setWeight] = useState("");
  const [lift, setLift] = useState<LiftForm | null>(null);
  const [editingLiftId, setEditingLiftId] = useState<number | null>(null);

  const refresh = () => utils.clientLogs.view.invalidate({ token });
  const onError = (error: { message: string }) => toast.error(error.message);

  const logBodyweight = trpc.clientLogs.logBodyweight.useMutation({
    onSuccess: () => {
      toast.success("Bodyweight saved.");
      setWeight("");
      setWeightDate(null);
      refresh();
    },
    onError,
  });
  const logLift = trpc.clientLogs.logLift.useMutation({
    onSuccess: () => {
      toast.success("Lift saved.");
      // Keep exercise, sets, reps, weight and date so the next set is one tap; clear only the note.
      setLift(current => ({ ...(current ?? emptyLift(today)), note: "" }));
      refresh();
    },
    onError,
  });
  const updateLift = trpc.clientLogs.updateLift.useMutation({
    onSuccess: () => {
      toast.success("Lift updated.");
      setEditingLiftId(null);
      setLift(emptyLift(today));
      refresh();
    },
    onError,
  });
  const deleteEntry = trpc.clientLogs.deleteEntry.useMutation({
    onSuccess: () => {
      toast.success("Entry deleted.");
      refresh();
    },
    onError,
  });

  if (view.isLoading) {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-lime" />
      </div>
    );
  }

  if (view.error || !view.data) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5">
        <div className="card-surface p-6 text-center">
          <BrandMark compact />
          <h1 className="mt-5 text-lg font-semibold">This link isn't active</h1>
          <p className="mt-2 text-sm text-soft">
            {view.error?.message ?? "Ask your coach for a fresh link and try again."}
          </p>
        </div>
      </div>
    );
  }

  const { firstName, coachName, coachLogo, suggestions, bodyweights, lifts } = view.data;
  const liftForm = lift ?? emptyLift(today);
  const setLiftField = (key: keyof LiftForm, value: string) => setLift({ ...liftForm, [key]: value });
  const busy = logBodyweight.isPending || logLift.isPending || updateLift.isPending || deleteEntry.isPending;

  const history: HistoryItem[] = [
    ...bodyweights.map(entry => ({ kind: "bodyweight" as const, entry })),
    ...lifts.map(entry => ({ kind: "lift" as const, entry })),
  ].sort((a, b) => b.entry.loggedOn.localeCompare(a.entry.loggedOn) || b.entry.createdAt.localeCompare(a.entry.createdAt));

  const submitLift = (event: React.FormEvent) => {
    event.preventDefault();
    const entry = {
      loggedOn: liftForm.loggedOn,
      exercise: liftForm.exercise,
      sets: toNumber(liftForm.sets),
      reps: toNumber(liftForm.reps),
      weightKg: toNumber(liftForm.weightKg || "0"),
      note: liftForm.note,
    };
    if (editingLiftId) updateLift.mutate({ token, id: editingLiftId, entry });
    else logLift.mutate({ token, entry });
  };

  const startEdit = (item: HistoryItem) => {
    if (item.kind === "bodyweight") {
      setWeightDate(item.entry.loggedOn);
      setWeight(String(item.entry.weightKg));
      document.getElementById("bodyweight")?.focus();
      return;
    }
    setEditingLiftId(item.entry.id);
    setLift({
      loggedOn: item.entry.loggedOn,
      exercise: item.entry.exercise,
      sets: String(item.entry.sets),
      reps: String(item.entry.reps),
      weightKg: String(item.entry.weightKg),
      note: item.entry.note ?? "",
    });
    document.getElementById("exercise")?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  return (
    <div className="mx-auto min-h-dvh w-full max-w-lg px-5 py-8">
      <ClientPageHeader coachName={coachName} coachLogo={coachLogo} label="Your training log" />
      <header className="mt-6">
        <h1 className="mt-2 text-2xl font-semibold">Log your training, {firstName}.</h1>
        <p className="mt-2 text-sm text-soft">
          Your coach sees these entries. You can fix an entry for 24 hours after saving it.
        </p>
      </header>

      <form
        className="card-surface mt-6 p-4"
        onSubmit={event => {
          event.preventDefault();
          logBodyweight.mutate({ token, entry: { loggedOn: weightDate ?? today, weightKg: toNumber(weight) } });
        }}
      >
        <div className="flex items-center gap-2">
          <Scale className="h-4 w-4 text-lime" />
          <label className="text-sm font-semibold" htmlFor="bodyweight">
            {weightDate && weightDate !== today ? `Bodyweight for ${shortDate(weightDate)}` : "Today's bodyweight"}
          </label>
        </div>
        <div className="mt-3 flex gap-2">
          <div className="relative flex-1">
            <input
              id="bodyweight"
              inputMode="decimal"
              autoComplete="off"
              className="field tnum pr-10 text-lg font-semibold"
              placeholder="e.g. 82.5"
              value={weight}
              onChange={event => setWeight(event.target.value)}
              required
            />
            <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-soft">kg</span>
          </div>
          <button
            type="submit"
            disabled={busy || !weight.trim()}
            className="rounded-xl bg-lime px-4 text-sm font-semibold text-lime-foreground disabled:opacity-50"
          >
            Save
          </button>
        </div>
        <p className="mt-2 text-[11px] text-soft">One entry per day: saving again the same day replaces it.</p>
      </form>

      <form className="card-surface mt-4 p-4" onSubmit={submitLift}>
        <div className="flex items-center gap-2">
          <Dumbbell className="h-4 w-4 text-lime" />
          <h2 className="text-sm font-semibold">{editingLiftId ? "Fix this lift" : "Log a lift"}</h2>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <label className="col-span-2">
            <span className="label-caps">Exercise</span>
            <input
              id="exercise"
              list="exercise-suggestions"
              autoComplete="off"
              className="field mt-1.5"
              placeholder="e.g. Back squat"
              value={liftForm.exercise}
              onChange={event => setLiftField("exercise", event.target.value)}
              required
            />
            <datalist id="exercise-suggestions">
              {suggestions.map(name => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </label>
          <label>
            <span className="label-caps">Sets</span>
            <input inputMode="numeric" className="field tnum mt-1.5" value={liftForm.sets} onChange={event => setLiftField("sets", event.target.value)} required />
          </label>
          <label>
            <span className="label-caps">Reps</span>
            <input inputMode="numeric" className="field tnum mt-1.5" value={liftForm.reps} onChange={event => setLiftField("reps", event.target.value)} required />
          </label>
          <label>
            <span className="label-caps">Weight (kg)</span>
            <input inputMode="decimal" className="field tnum mt-1.5" placeholder="0 for bodyweight" value={liftForm.weightKg} onChange={event => setLiftField("weightKg", event.target.value)} />
          </label>
          <label>
            <span className="label-caps">Date</span>
            <input type="date" max={today} className="field mt-1.5" value={liftForm.loggedOn} onChange={event => setLiftField("loggedOn", event.target.value)} required />
          </label>
          <label className="col-span-2">
            <span className="label-caps">Note (optional)</span>
            <input maxLength={200} className="field mt-1.5" placeholder="e.g. last set was a grind" value={liftForm.note} onChange={event => setLiftField("note", event.target.value)} />
            <span className="mt-1.5 block text-[11px] text-soft">{NOTE_REMINDER}</span>
          </label>
        </div>
        <div className="mt-4 flex gap-2">
          {editingLiftId && (
            <button
              type="button"
              onClick={() => {
                setEditingLiftId(null);
                setLift(emptyLift(today));
              }}
              className="rounded-xl border border-border px-4 py-3 text-sm font-semibold text-soft"
            >
              Cancel
            </button>
          )}
          <button
            type="submit"
            disabled={busy}
            className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-lime px-4 py-3 text-sm font-semibold text-lime-foreground disabled:opacity-60"
          >
            {(logLift.isPending || updateLift.isPending) && <Loader2 className="h-4 w-4 animate-spin" />}
            {editingLiftId ? "Save changes" : "Save lift"}
          </button>
        </div>
      </form>

      {view.data.photos.enabled && (
        <PhotoUpload
          token={token}
          today={today}
          count={view.data.photos.count}
          max={view.data.photos.max}
          onUploaded={refresh}
        />
      )}

      <section className="card-surface mt-4 overflow-hidden">
        <h2 className="px-4 pt-4 pb-3 text-sm font-semibold">Your last 30 days</h2>
        {history.length === 0 ? (
          <p className="border-t border-border px-4 py-5 text-sm text-soft">Nothing logged yet. Your entries will show here.</p>
        ) : (
          <ul className="border-t border-border">
            {history.map(item => (
              <li key={`${item.kind}-${item.entry.id}`} className="flex items-center gap-3 border-b border-border px-4 py-3 last:border-b-0">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">
                    {item.kind === "bodyweight"
                      ? `Bodyweight ${item.entry.weightKg} kg`
                      : `${item.entry.exercise} · ${item.entry.sets}×${item.entry.reps} @ ${item.entry.weightKg} kg`}
                  </div>
                  <div className="truncate text-xs text-soft">
                    {shortDate(item.entry.loggedOn)}
                    {item.kind === "lift" && item.entry.note ? ` · ${item.entry.note}` : ""}
                    {item.entry.enteredBy === "coach" ? " · added by your coach" : ""}
                  </div>
                </div>
                {item.entry.editable && (
                  <div className="flex shrink-0 gap-1">
                    <button type="button" aria-label="Edit entry" disabled={busy} onClick={() => startEdit(item)} className="rounded-lg p-2 text-soft hover:text-foreground disabled:opacity-50">
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      aria-label="Delete entry"
                      disabled={busy}
                      onClick={() => window.confirm("Delete this entry?") && deleteEntry.mutate({ token, kind: item.kind, id: item.entry.id })}
                      className="rounded-lg p-2 text-soft hover:text-danger disabled:opacity-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="mt-5 text-center text-sm">
        <Link href={`/check-in/${token}`} className="tap font-semibold text-lime">
          Weekly check-in →
        </Link>
      </p>
      <p className="mt-3 text-center text-[11px] text-soft">CoachOS AI (Beta) · only you and your coach see this log.</p>
      <LegalLinks className="mt-3 pb-6" />
    </div>
  );
}
