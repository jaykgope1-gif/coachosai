import { trpc } from "@/lib/trpc";
import type { ProgramDay, ProgramDraft, ProgramTemplate } from "@shared/coach";
import {
  BookmarkPlus,
  Check,
  Copy,
  LayoutTemplate,
  Pencil,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Wand2,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { useLocation } from "wouter";

function newId(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

/** A template's days with fresh ids, so editing the new program never touches the template. */
function fromTemplate(template: ProgramTemplate): ProgramDraft {
  return {
    title: template.title,
    summary: template.summary,
    coachNotes: template.coachNotes,
    days: template.days.map(day => ({
      ...day,
      id: newId("d"),
      exercises: day.exercises.map(exercise => ({ ...exercise, id: newId("e") })),
    })),
  };
}

/** The coach's templates: rename or delete. Starting from one happens in step 2. */
function TemplateList({ templates, onChanged }: { templates: ProgramTemplate[]; onChanged: () => void }) {
  const [editingId, setEditingId] = useState<number | null>(null);
  const [name, setName] = useState("");
  const rename = trpc.templates.rename.useMutation({
    onSuccess: () => {
      setEditingId(null);
      toast.success("Template renamed.");
      onChanged();
    },
    onError: error => toast.error(error.message),
  });
  const remove = trpc.templates.delete.useMutation({
    onSuccess: () => {
      toast.success("Template deleted. Programs made from it are unchanged.");
      onChanged();
    },
    onError: error => toast.error(error.message),
  });

  return (
    <section className="card-surface animate-rise overflow-hidden">
      <div className="flex items-center gap-2 px-4 pt-4 pb-3">
        <LayoutTemplate className="h-4 w-4 text-soft" />
        <h2 className="text-sm font-semibold">Your templates</h2>
        <span className="text-xs text-soft">{templates.length}</span>
      </div>
      <ul className="border-t border-border">
        {templates.map(template => (
          <li key={template.id} className="flex flex-wrap items-center gap-3 border-t border-border px-4 py-3 first:border-t-0">
            {editingId === template.id ? (
              <form
                className="flex min-w-0 flex-1 gap-2"
                onSubmit={event => {
                  event.preventDefault();
                  rename.mutate({ id: template.id, name });
                }}
              >
                <label className="sr-only" htmlFor={`rename-${template.id}`}>
                  New name for {template.name}
                </label>
                <input id={`rename-${template.id}`} className="field text-sm" value={name} maxLength={120} onChange={event => setName(event.target.value)} autoFocus />
                <button type="submit" disabled={rename.isPending || !name.trim()} className="rounded-xl bg-lime px-3 py-2 text-xs font-semibold text-lime-foreground disabled:opacity-50">
                  Save
                </button>
                <button type="button" onClick={() => setEditingId(null)} className="rounded-xl border border-border px-3 py-2 text-xs font-semibold text-soft">
                  Cancel
                </button>
              </form>
            ) : (
              <>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-sm font-semibold">{template.name}</span>
                    {template.isSample && <span className="shrink-0 rounded-full border border-border px-1.5 py-px text-[10px] font-semibold text-soft">Sample data</span>}
                  </span>
                  <span className="block text-xs text-soft">
                    {template.dayCount} day{template.dayCount === 1 ? "" : "s"} · {template.exerciseCount} exercises
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(template.id);
                    setName(template.name);
                  }}
                  className="flex items-center gap-1 text-xs font-semibold text-soft hover:text-foreground"
                >
                  <Pencil className="h-3.5 w-3.5" /> Rename
                </button>
                <button
                  type="button"
                  disabled={remove.isPending}
                  onClick={() => window.confirm(`Delete the template "${template.name}"? Programs already made from it stay as they are.`) && remove.mutate({ id: template.id })}
                  className="flex items-center gap-1 text-xs font-semibold text-soft hover:text-danger"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function StepHeading({
  step,
  title,
  hint,
}: {
  step: string;
  title: string;
  hint?: string;
}) {
  return (
    <div className="flex items-baseline gap-3">
      <span className="tnum flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-lime-soft text-[11px] font-bold text-lime">
        {step}
      </span>
      <div>
        <h2 className="text-sm font-semibold">{title}</h2>
        {hint && <p className="mt-0.5 text-xs text-soft">{hint}</p>}
      </div>
    </div>
  );
}

export default function ProgramBuilder({ clientId }: { clientId?: number }) {
  const [, navigate] = useLocation();
  const clientsQuery = trpc.clients.list.useQuery();
  const clients = clientsQuery.data ?? [];

  const [selectedId, setSelectedId] = useState<number | null>(clientId ?? null);
  useEffect(() => {
    if (clientId) setSelectedId(clientId);
  }, [clientId]);

  const detailQuery = trpc.clients.detail.useQuery(
    { clientId: selectedId ?? 0 },
    { enabled: selectedId !== null }
  );
  const client = detailQuery.data;

  const [goal, setGoal] = useState("");
  const [experienceLevel, setExperienceLevel] = useState("Intermediate");
  const [daysPerWeek, setDaysPerWeek] = useState(4);
  const [equipment, setEquipment] = useState("");
  const [injuriesNotes, setInjuriesNotes] = useState("");
  const [instructions, setInstructions] = useState("");
  const [draft, setDraft] = useState<ProgramDraft | null>(null);
  const [loadedClientId, setLoadedClientId] = useState<number | null>(null);
  const templatesQuery = trpc.templates.list.useQuery();
  const templates = templatesQuery.data ?? [];
  const [templateId, setTemplateId] = useState<number | "">("");
  const [templateName, setTemplateName] = useState<string | null>(null);
  const saveTemplate = trpc.templates.save.useMutation({
    onSuccess: template => {
      setTemplateName(null);
      toast.success(`Saved as template "${template.name}".`);
      void templatesQuery.refetch();
    },
    onError: error => toast.error(error.message),
  });
  const applyTemplate = () => {
    const template = templates.find(option => option.id === templateId);
    if (!template) return;
    if (draft && !window.confirm(`Replace the current draft with the template "${template.name}"?`)) return;
    setDraft(fromTemplate(template));
    toast.success(`Started from "${template.name}". Edit it for ${client?.name ?? "this client"} before you assign it.`);
  };

  // Pre-fill the brief the moment a client is picked: the coach should never
  // retype what the roster already knows.
  useEffect(() => {
    if (!client || loadedClientId === client.id) return;
    setGoal(client.goal);
    setExperienceLevel(client.experienceLevel);
    setDaysPerWeek(client.daysPerWeek);
    setEquipment(client.equipment);
    setInjuriesNotes(client.injuriesNotes);
    setInstructions("");
    setDraft(
      client.latestDraft
        ? {
            title: client.latestDraft.title,
            summary: client.latestDraft.summary,
            coachNotes: client.latestDraft.coachNotes,
            days: client.latestDraft.days,
          }
        : null
    );
    setLoadedClientId(client.id);
  }, [client, loadedClientId]);

  const generate = trpc.ai.generateProgram.useMutation({
    onSuccess: result => {
      setDraft({
        title: result.title,
        summary: result.summary,
        coachNotes: result.coachNotes,
        days: result.days,
      });
      toast.success("Draft ready — edit anything before you send it.");
    },
    onError: error => toast.error(error.message),
  });

  const save = trpc.programs.save.useMutation({
    onSuccess: saved => {
      toast.success(
        saved.status === "assigned"
          ? `Program assigned to ${saved.clientName}.`
          : "Draft saved."
      );
      if (saved.status === "assigned") navigate(`/clients/${saved.clientId}`);
    },
    onError: error => toast.error(error.message),
  });

  const exerciseCount = useMemo(
    () => draft?.days.reduce((total, day) => total + day.exercises.length, 0) ?? 0,
    [draft]
  );

  const updateDay = (dayId: string, patch: Partial<ProgramDay>) => {
    setDraft(current =>
      current
        ? {
            ...current,
            days: current.days.map(day => (day.id === dayId ? { ...day, ...patch } : day)),
          }
        : current
    );
  };

  const updateExercise = (
    dayId: string,
    exerciseId: string,
    patch: Partial<ProgramDay["exercises"][number]>
  ) => {
    setDraft(current =>
      current
        ? {
            ...current,
            days: current.days.map(day =>
              day.id === dayId
                ? {
                    ...day,
                    exercises: day.exercises.map(exercise =>
                      exercise.id === exerciseId ? { ...exercise, ...patch } : exercise
                    ),
                  }
                : day
            ),
          }
        : current
    );
  };

  const addExercise = (dayId: string) => {
    setDraft(current =>
      current
        ? {
            ...current,
            days: current.days.map(day =>
              day.id === dayId
                ? {
                    ...day,
                    exercises: [
                      ...day.exercises,
                      { id: newId("e"), name: "", sets: 3, reps: "8-10", notes: "" },
                    ],
                  }
                : day
            ),
          }
        : current
    );
  };

  const removeExercise = (dayId: string, exerciseId: string) => {
    setDraft(current =>
      current
        ? {
            ...current,
            days: current.days.map(day =>
              day.id === dayId
                ? {
                    ...day,
                    exercises: day.exercises.filter(exercise => exercise.id !== exerciseId),
                  }
                : day
            ),
          }
        : current
    );
  };

  const addDay = () => {
    setDraft(current =>
      current
        ? {
            ...current,
            days: [
              ...current.days,
              {
                id: newId("d"),
                day: `Day ${current.days.length + 1}`,
                focus: "",
                exercises: [{ id: newId("e"), name: "", sets: 3, reps: "8-10", notes: "" }],
              },
            ],
          }
        : current
    );
  };

  const removeDay = (dayId: string) => {
    setDraft(current =>
      current ? { ...current, days: current.days.filter(day => day.id !== dayId) } : current
    );
  };

  const canGenerate = selectedId !== null && !generate.isPending;
  const canSave =
    draft !== null &&
    draft.days.length > 0 &&
    draft.days.every(
      day => day.exercises.length > 0 && day.exercises.every(exercise => exercise.name.trim())
    );

  const generateNow = () => {
    if (selectedId === null) {
      toast.error("Pick a client first.");
      return;
    }
    if (draft && !window.confirm("Replace the current draft with a fresh AI draft?")) return;
    generate.mutate({
      clientId: selectedId,
      goal,
      experienceLevel,
      daysPerWeek,
      equipment,
      injuriesNotes,
      focusLift: client?.focusLift ?? "Back squat",
      instructions: instructions.trim() || undefined,
    });
  };

  return (
    <div className="space-y-5">
      <header className="animate-rise">
        <div className="pulse-rule mb-4" />
        <h1 className="text-2xl font-semibold sm:text-[28px]">AI Program Builder</h1>
        <p className="mt-2 text-sm text-soft">
          Pick a client, press Generate, then edit every set and rep.{" "}
          <span className="text-foreground">AI drafts. You decide.</span>
        </p>
        <p className="mt-2 text-xs font-medium text-warn">
          AI draft for coach review. Check injuries and contraindications before assigning.
        </p>
      </header>

      <section className="card-surface animate-rise p-4 sm:p-5">
        <StepHeading
          step="1"
          title="Who is this program for?"
          hint="Everything below is pre-filled from their profile."
        />
        <select
          className="field mt-3"
          value={selectedId ?? ""}
          onChange={event => setSelectedId(Number(event.target.value))}
        >
          <option value="" disabled>
            Choose a client…
          </option>
          {clients.map(option => (
            <option key={option.id} value={option.id}>
              {option.name} — {option.goal}
            </option>
          ))}
        </select>

        {client && (
          <>
            <div className="mt-5 border-t border-border pt-5">
              <StepHeading step="2" title="Check the training brief" hint="Edit anything that has changed." />
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="label-caps" htmlFor="pb-goal">
                    Goal
                  </label>
                  <input
                    id="pb-goal"
                    className="field mt-1.5"
                    value={goal}
                    onChange={event => setGoal(event.target.value)}
                  />
                </div>
                <div>
                  <label className="label-caps" htmlFor="pb-exp">
                    Experience level
                  </label>
                  <select
                    id="pb-exp"
                    className="field mt-1.5"
                    value={experienceLevel}
                    onChange={event => setExperienceLevel(event.target.value)}
                  >
                    {["Beginner", "Intermediate", "Advanced"].map(level => (
                      <option key={level} value={level}>
                        {level}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label-caps" htmlFor="pb-days">
                    Days per week
                  </label>
                  <select
                    id="pb-days"
                    className="field mt-1.5"
                    value={daysPerWeek}
                    onChange={event => setDaysPerWeek(Number(event.target.value))}
                  >
                    {[1, 2, 3, 4, 5, 6, 7].map(days => (
                      <option key={days} value={days}>
                        {days} {days === 1 ? "day" : "days"}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="label-caps" htmlFor="pb-equipment">
                    Equipment available
                  </label>
                  <input
                    id="pb-equipment"
                    className="field mt-1.5"
                    value={equipment}
                    onChange={event => setEquipment(event.target.value)}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="label-caps" htmlFor="pb-injuries">
                    Injuries / notes
                  </label>
                  <textarea
                    id="pb-injuries"
                    rows={2}
                    className="field mt-1.5 resize-y"
                    value={injuriesNotes}
                    onChange={event => setInjuriesNotes(event.target.value)}
                    placeholder="None reported"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="label-caps" htmlFor="pb-instructions">
                    Anything you want the draft to focus on? (optional)
                  </label>
                  <input
                    id="pb-instructions"
                    className="field mt-1.5"
                    value={instructions}
                    onChange={event => setInstructions(event.target.value)}
                    placeholder="e.g. keep it to 45 minutes, more posterior chain"
                  />
                </div>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-border pt-5">
              <button
                type="button"
                onClick={generateNow}
                disabled={!canGenerate}
                className="flex items-center gap-2 rounded-xl bg-lime px-4 py-2.5 text-sm font-semibold text-lime-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {generate.isPending ? (
                  <>
                    <RefreshCw className="h-4 w-4 animate-spin" />
                    Generating {daysPerWeek}-day draft…
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    {draft ? "Regenerate draft" : `Generate ${daysPerWeek}-day draft`}
                  </>
                )}
              </button>
              <span className="text-xs text-soft">
                Usually a few seconds — you can edit everything afterwards.
              </span>
            </div>

            {templates.length > 0 && (
              <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-white/3 p-3">
                <LayoutTemplate className="h-4 w-4 text-soft" />
                <label className="text-xs font-semibold text-soft" htmlFor="pb-template">
                  Or start from a template (no AI)
                </label>
                <select
                  id="pb-template"
                  className="field max-w-xs flex-1 py-1.5 text-sm"
                  value={templateId}
                  onChange={event => setTemplateId(event.target.value ? Number(event.target.value) : "")}
                >
                  <option value="">Choose a template…</option>
                  {templates.map(template => (
                    <option key={template.id} value={template.id}>
                      {template.name} ({template.dayCount} days)
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={templateId === ""}
                  onClick={applyTemplate}
                  className="rounded-xl border border-lime/40 bg-lime-soft px-3 py-1.5 text-xs font-semibold text-lime disabled:opacity-50"
                >
                  Use template
                </button>
              </div>
            )}

            {generate.isPending && (
              <div className="mt-4 space-y-2">
                {[0, 1, 2].map(index => (
                  <div key={index} className="shimmer h-16 rounded-xl" />
                ))}
              </div>
            )}
          </>
        )}
      </section>

      {draft && (
        <section className="card-surface animate-rise p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <StepHeading
              step="3"
              title="Edit the draft"
              hint={`${draft.days.length} days · ${exerciseCount} exercises · saved programs stay with the client`}
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!canSave}
                onClick={() => setTemplateName(value => (value === null ? draft.title.trim() || "Weekly program" : null))}
                className="flex items-center gap-1.5 rounded-xl border border-border px-3.5 py-2 text-xs font-semibold text-soft transition-colors hover:text-foreground disabled:opacity-40"
              >
                <BookmarkPlus className="h-3.5 w-3.5" /> Save as template
              </button>
              <button
                type="button"
                disabled={!canSave || save.isPending}
                onClick={() =>
                  selectedId !== null &&
                  save.mutate({
                    clientId: selectedId,
                    title: draft.title.trim() || "Weekly program",
                    summary: draft.summary,
                    coachNotes: draft.coachNotes,
                    days: draft.days,
                    status: "draft",
                  })
                }
                className="rounded-xl border border-border px-3.5 py-2 text-xs font-semibold text-soft transition-colors hover:text-foreground disabled:opacity-40"
              >
                Save draft
              </button>
              <button
                type="button"
                disabled={!canSave || save.isPending}
                onClick={() =>
                  selectedId !== null &&
                  save.mutate({
                    clientId: selectedId,
                    title: draft.title.trim() || "Weekly program",
                    summary: draft.summary,
                    coachNotes: draft.coachNotes,
                    days: draft.days,
                    status: "assigned",
                  })
                }
                className="flex items-center gap-1.5 rounded-xl bg-lime px-3.5 py-2 text-xs font-semibold text-lime-foreground transition-opacity hover:opacity-90 disabled:opacity-40"
              >
                <Check className="h-3.5 w-3.5" />
                {save.isPending ? "Saving…" : `Assign to ${client?.name ?? "client"}`}
              </button>
            </div>
          </div>

          {templateName !== null && (
            <form
              className="mt-3 flex flex-wrap items-end gap-2 rounded-xl border border-border bg-white/3 p-3"
              onSubmit={event => {
                event.preventDefault();
                saveTemplate.mutate({ name: templateName, title: draft.title.trim() || "Weekly program", summary: draft.summary, coachNotes: draft.coachNotes, days: draft.days });
              }}
            >
              <label className="min-w-0 flex-1">
                <span className="label-caps">Template name</span>
                <input className="field mt-1.5 text-sm" value={templateName} maxLength={120} onChange={event => setTemplateName(event.target.value)} autoFocus />
              </label>
              <button type="submit" disabled={saveTemplate.isPending || !templateName.trim()} className="rounded-xl bg-lime px-3.5 py-2 text-xs font-semibold text-lime-foreground disabled:opacity-50">
                {saveTemplate.isPending ? "Saving…" : "Save template"}
              </button>
              <button type="button" onClick={() => setTemplateName(null)} className="rounded-xl border border-border px-3 py-2 text-xs font-semibold text-soft">
                Cancel
              </button>
              <p className="w-full text-[11px] text-soft">The template keeps the days, exercises and notes; it doesn't change this client's program.</p>
            </form>
          )}

          {!canSave && (
            <p className="mt-3 rounded-xl border border-warn/35 bg-warn/10 px-3 py-2 text-xs text-warn">
              Give every exercise a name before saving — empty rows are not allowed.
            </p>
          )}

          <div className="mt-4 space-y-3 border-t border-border pt-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label-caps" htmlFor="pb-title">
                  Program title
                </label>
                <input
                  id="pb-title"
                  className="field mt-1.5"
                  value={draft.title}
                  onChange={event => setDraft({ ...draft, title: event.target.value })}
                />
              </div>
              <div>
                <label className="label-caps" htmlFor="pb-summary">
                  Structure summary
                </label>
                <input
                  id="pb-summary"
                  className="field mt-1.5"
                  value={draft.summary}
                  onChange={event => setDraft({ ...draft, summary: event.target.value })}
                />
              </div>
            </div>

            {draft.days.map(day => (
              <div key={day.id} className="rounded-2xl border border-border bg-white/3 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    aria-label="Day label"
                    className="field w-28 shrink-0 font-semibold"
                    value={day.day}
                    onChange={event => updateDay(day.id, { day: event.target.value })}
                  />
                  <input
                    aria-label="Day focus"
                    className="field min-w-0 flex-1"
                    value={day.focus}
                    placeholder="Focus, e.g. Lower — Squat focus"
                    onChange={event => updateDay(day.id, { focus: event.target.value })}
                  />
                  <button
                    type="button"
                    onClick={() => removeDay(day.id)}
                    aria-label={`Remove ${day.day}`}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border text-soft transition-colors hover:text-danger"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="mt-3 space-y-2">
                  <div className="hidden gap-2 px-1 sm:grid sm:grid-cols-[1fr_64px_88px_1fr_36px]">
                    <span className="label-caps">Exercise</span>
                    <span className="label-caps">Sets</span>
                    <span className="label-caps">Reps</span>
                    <span className="label-caps">Note</span>
                    <span />
                  </div>
                  {day.exercises.map(exercise => (
                    <div
                      key={exercise.id}
                      className="grid gap-2 sm:grid-cols-[1fr_64px_88px_1fr_36px]"
                    >
                      <input
                        aria-label="Exercise name"
                        className="field"
                        value={exercise.name}
                        placeholder="Exercise name"
                        onChange={event =>
                          updateExercise(day.id, exercise.id, { name: event.target.value })
                        }
                      />
                      <input
                        aria-label="Sets"
                        type="number"
                        min={1}
                        max={20}
                        className="field tnum"
                        value={exercise.sets}
                        onChange={event =>
                          updateExercise(day.id, exercise.id, {
                            sets: Math.max(1, Number(event.target.value) || 1),
                          })
                        }
                      />
                      <input
                        aria-label="Reps"
                        className="field"
                        value={exercise.reps}
                        onChange={event =>
                          updateExercise(day.id, exercise.id, { reps: event.target.value })
                        }
                      />
                      <input
                        aria-label="Note"
                        className="field"
                        value={exercise.notes}
                        placeholder="Cue or load"
                        onChange={event =>
                          updateExercise(day.id, exercise.id, { notes: event.target.value })
                        }
                      />
                      <button
                        type="button"
                        onClick={() => removeExercise(day.id, exercise.id)}
                        aria-label="Remove exercise"
                        className="flex h-9 w-9 items-center justify-center rounded-xl border border-border text-soft transition-colors hover:text-danger"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => addExercise(day.id)}
                    className="flex items-center gap-1.5 rounded-xl border border-dashed border-border px-3 py-1.5 text-xs font-semibold text-soft transition-colors hover:text-foreground"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add exercise
                  </button>
                </div>
              </div>
            ))}

            <button
              type="button"
              onClick={addDay}
              className="flex items-center gap-1.5 rounded-xl border border-dashed border-border px-3 py-2 text-xs font-semibold text-soft transition-colors hover:text-foreground"
            >
              <Plus className="h-3.5 w-3.5" />
              Add training day
            </button>

            <div>
              <label className="label-caps" htmlFor="pb-notes">
                Notes for you (saved with the program)
              </label>
              <textarea
                id="pb-notes"
                rows={2}
                className="field mt-1.5 resize-y"
                value={draft.coachNotes}
                onChange={event => setDraft({ ...draft, coachNotes: event.target.value })}
              />
            </div>

            <p className="flex items-center gap-1.5 text-xs text-soft">
              <Copy className="h-3.5 w-3.5" />
              Assigning replaces any program currently assigned to {client?.name}. Saved drafts
              stay on their profile.
            </p>
          </div>
        </section>
      )}

      {templates.length > 0 && <TemplateList templates={templates} onChanged={() => void templatesQuery.refetch()} />}

      {!client && !clientsQuery.isLoading && (
        <section className="card-surface flex flex-col items-center px-6 py-12 text-center">
          <Wand2 className="h-6 w-6 text-lime" />
          <h2 className="mt-3 text-base font-semibold">Choose a client to begin</h2>
          <p className="mt-1 max-w-sm text-sm text-soft">
            Their goal, experience, schedule, equipment and injury notes load straight into the
            brief — then one button writes the first draft.
          </p>
          {clients.length > 0 && (
            <button
              type="button"
              onClick={() => setSelectedId(clients[0].id)}
              className="mt-4 rounded-xl bg-lime px-4 py-2 text-sm font-semibold text-lime-foreground"
            >
              Start with {clients[0].name}
            </button>
          )}
        </section>
      )}
    </div>
  );
}
