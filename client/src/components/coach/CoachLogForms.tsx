import { trpc } from "@/lib/trpc";
import type { ClientDetail, LiftLog } from "@shared/coach";
import { useState } from "react";
import { toast } from "sonner";

/**
 * Forms the coach uses to record results a client sent another way (e.g. a
 * WhatsApp message): a weigh-in, a lift, or a whole workout session. Entries
 * are marked as coach-entered, so the client's own log page can't change them.
 */

function today(): string {
  return new Date().toLocaleDateString("en-CA");
}

function useSaved(onSaved: () => void, message: string) {
  return {
    onSuccess: () => {
      toast.success(message);
      onSaved();
    },
    onError: (error: { message: string }) => toast.error(error.message),
  };
}

function FormShell({
  title,
  onCancel,
  pending,
  children,
  onSubmit,
  clientSees = true,
}: {
  title: string;
  onCancel: () => void;
  pending: boolean;
  children: React.ReactNode;
  onSubmit: () => void;
  /** Weigh-ins and lifts show on the client's log page; sessions don't. */
  clientSees?: boolean;
}) {
  return (
    <form
      className="border-b border-border bg-white/3 px-4 py-4"
      onSubmit={event => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <div className="mb-3 text-xs font-semibold">{title}</div>
      <div className="grid gap-3 sm:grid-cols-2">{children}</div>
      <p className="mt-3 text-[11px] text-soft">
        {clientSees ? "Marked as added by you; the client sees it on their log page but can't change it." : "Marked as added by you. Only you see sessions."}
      </p>
      <div className="mt-3 flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="rounded-xl border border-border px-3 py-2 text-xs font-semibold text-soft">
          Cancel
        </button>
        <button type="submit" disabled={pending} className="rounded-xl bg-lime px-3.5 py-2 text-xs font-semibold text-lime-foreground disabled:opacity-50">
          {pending ? "Saving…" : "Save"}
        </button>
      </div>
    </form>
  );
}

function Field({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <label className={wide ? "sm:col-span-2" : ""}>
      <span className="label-caps">{label}</span>
      <div className="mt-1.5">{children}</div>
    </label>
  );
}

export function WeighInForm({ clientId, existing, onDone }: { clientId: number; existing?: { loggedOn: string; weightKg: number }; onDone: () => void }) {
  const [loggedOn, setLoggedOn] = useState(existing?.loggedOn ?? today());
  const [weight, setWeight] = useState(existing ? String(existing.weightKg) : "");
  const save = trpc.coachLogs.saveBodyweight.useMutation(useSaved(onDone, "Weigh-in saved."));
  return (
    <FormShell
      title={existing ? "Edit weigh-in" : "Add a weigh-in"}
      onCancel={onDone}
      pending={save.isPending}
      onSubmit={() => save.mutate({ clientId, entry: { loggedOn, weightKg: Number(weight) } })}
    >
      <Field label="Date">
        <input type="date" className="field" value={loggedOn} max={today()} onChange={event => setLoggedOn(event.target.value)} required />
      </Field>
      <Field label="Bodyweight (kg)">
        <input type="number" inputMode="decimal" step="0.1" min="25" max="300" className="field" value={weight} onChange={event => setWeight(event.target.value)} required />
      </Field>
      <p className="text-[11px] text-soft sm:col-span-2">One weigh-in per day: this replaces any entry already on that date.</p>
    </FormShell>
  );
}

export function LiftForm({ clientId, focusLift, existing, onDone }: { clientId: number; focusLift: string; existing?: LiftLog; onDone: () => void }) {
  const [form, setForm] = useState({
    loggedOn: existing?.loggedOn ?? today(),
    exercise: existing?.exercise ?? (focusLift === "Key lift" ? "" : focusLift),
    sets: String(existing?.sets ?? 3),
    reps: String(existing?.reps ?? 5),
    weightKg: existing ? String(existing.weightKg) : "",
    note: existing?.note ?? "",
  });
  const set = (key: keyof typeof form) => (event: React.ChangeEvent<HTMLInputElement>) => setForm(current => ({ ...current, [key]: event.target.value }));
  const save = trpc.coachLogs.saveLift.useMutation(useSaved(onDone, existing ? "Lift updated." : "Lift saved."));
  return (
    <FormShell
      title={existing ? "Edit lift" : "Add a lift or key-lift result"}
      onCancel={onDone}
      pending={save.isPending}
      onSubmit={() =>
        save.mutate({
          clientId,
          id: existing?.id ?? null,
          entry: { loggedOn: form.loggedOn, exercise: form.exercise, sets: Number(form.sets), reps: Number(form.reps), weightKg: Number(form.weightKg), note: form.note.trim() || undefined },
        })
      }
    >
      <Field label="Date">
        <input type="date" className="field" value={form.loggedOn} max={today()} onChange={set("loggedOn")} required />
      </Field>
      <Field label="Exercise">
        <input className="field" value={form.exercise} onChange={set("exercise")} placeholder="e.g. Back squat" required />
      </Field>
      <Field label="Sets">
        <input type="number" inputMode="numeric" min="1" max="20" className="field" value={form.sets} onChange={set("sets")} required />
      </Field>
      <Field label="Reps">
        <input type="number" inputMode="numeric" min="1" max="100" className="field" value={form.reps} onChange={set("reps")} required />
      </Field>
      <Field label="Weight (kg)">
        <input type="number" inputMode="decimal" step="0.5" min="0" max="500" className="field" value={form.weightKg} onChange={set("weightKg")} required />
      </Field>
      <Field label="Note (optional)">
        <input className="field" maxLength={200} value={form.note} onChange={set("note")} placeholder="e.g. from WhatsApp, felt easy" />
      </Field>
    </FormShell>
  );
}

type Session = ClientDetail["sessions"][number];

export function SessionForm({ client, existing, onDone }: { client: ClientDetail; existing?: Session; onDone: () => void }) {
  const days = client.assignedProgram?.days ?? [];
  const dayLabel = (id: string) => {
    const day = days.find(candidate => candidate.id === id);
    return day ? [day.day, day.focus].filter(Boolean).join(" · ") : "";
  };
  const [form, setForm] = useState({
    performedOn: existing ? new Date(existing.performedAt).toLocaleDateString("en-CA") : today(),
    programDayId: existing?.programDayId ?? "",
    name: existing?.name ?? "",
    status: existing?.status ?? ("completed" as "completed" | "missed"),
    note: existing?.note ?? "",
  });
  const save = trpc.coachLogs.saveSession.useMutation(useSaved(onDone, existing ? "Session updated." : "Session saved."));
  return (
    <FormShell
      title={existing ? "Edit session" : "Add a workout session"}
      clientSees={false}
      onCancel={onDone}
      pending={save.isPending}
      onSubmit={() =>
        save.mutate({
          clientId: client.id,
          id: existing?.id ?? null,
          entry: {
            performedOn: form.performedOn,
            name: form.name.trim() || dayLabel(form.programDayId) || "Workout",
            focus: form.programDayId ? days.find(day => day.id === form.programDayId)?.focus ?? "" : "",
            status: form.status,
            programDayId: form.programDayId || null,
            note: form.note.trim() || undefined,
          },
        })
      }
    >
      <Field label="Date">
        <input type="date" className="field" value={form.performedOn} max={today()} onChange={event => setForm(current => ({ ...current, performedOn: event.target.value }))} required />
      </Field>
      <Field label="Which session?">
        <select
          className="field"
          value={form.programDayId}
          onChange={event => setForm(current => ({ ...current, programDayId: event.target.value, name: event.target.value ? dayLabel(event.target.value) : current.name }))}
        >
          <option value="">{days.length ? "Something else (not a program day)" : "Session (no program assigned)"}</option>
          {days.map(day => (
            <option key={day.id} value={day.id}>
              {dayLabel(day.id)}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Name">
        <input className="field" value={form.name} maxLength={160} onChange={event => setForm(current => ({ ...current, name: event.target.value }))} placeholder="e.g. Day 2 · Lower, or 5 km run" />
      </Field>
      <Field label="Done or missed?">
        <select className="field" value={form.status} onChange={event => setForm(current => ({ ...current, status: event.target.value as "completed" | "missed" }))}>
          <option value="completed">Done</option>
          <option value="missed">Missed</option>
        </select>
      </Field>
      <Field label="Note (optional)" wide>
        <input className="field" maxLength={300} value={form.note} onChange={event => setForm(current => ({ ...current, note: event.target.value }))} placeholder="e.g. sent a photo of their log on WhatsApp" />
      </Field>
      {form.programDayId && <p className="text-[11px] text-soft sm:col-span-2">Counts for this program day in "Program vs logged".</p>}
    </FormShell>
  );
}
