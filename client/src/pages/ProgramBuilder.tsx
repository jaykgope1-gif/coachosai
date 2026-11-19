import { trpc } from "@/lib/trpc";
import { EmptyState } from "@/components/EmptyState";
import { PageSkeleton, Skeleton } from "@/components/Skeletons";
import type { ProgramDay, ProgramDraft } from "@shared/coach";
import { BETA_DATA_NOTICE } from "@shared/const";
import { PROGRAM_LIMITS, programSaveProblem } from "@shared/programRules";
import {
  Check,
  Copy,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  UserPlus,
  Wand2,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { useLocation } from "wouter";

function newId(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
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
      <span className="tnum flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-lime-soft text-xs font-bold text-lime">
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
  /** True when the draft on screen has changes that aren't saved yet. */
  const [unsaved, setUnsaved] = useState(false);

  // Warn before closing or reloading the tab with an unsaved draft.
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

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
    setUnsaved(false);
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
      setUnsaved(true);
      toast.success("Draft ready — edit anything before you send it.");
    },
    onError: error => toast.error(error.message),
  });

  const save = trpc.programs.save.useMutation({
    onSuccess: saved => {
      setUnsaved(false);
      toast.success(
        saved.status === "assigned"
          ? `Program assigned to ${saved.clientName}. Now send it to them.`
          : "Draft saved."
      );
      // The profile then shows "Assigned! Now send it to <name>": assigning alone sends the client nothing.
      if (saved.status === "assigned") navigate(`/clients/${saved.clientId}?assigned=1`);
    },
    onError: error => toast.error(error.message),
  });

  const exerciseCount = useMemo(
    () => draft?.days.reduce((total, day) => total + day.exercises.length, 0) ?? 0,
    [draft]
  );

  const editDraft: typeof setDraft = update => {
    setUnsaved(true);
    setDraft(update);
  };

  const updateDay = (dayId: string, patch: Partial<ProgramDay>) => {
    editDraft(current =>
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
    editDraft(current =>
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
    if (draft?.days.find(day => day.id === dayId)?.exercises.length === PROGRAM_LIMITS.exercisesPerDay) return;
    editDraft(current =>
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
    editDraft(current =>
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
    if ((draft?.days.length ?? 0) >= PROGRAM_LIMITS.days) return;
    editDraft(current =>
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
    editDraft(current =>
      current ? { ...current, days: current.days.filter(day => day.id !== dayId) } : current
    );
  };

  const canGenerate = selectedId !== null && !generate.isPending;
  const saveProblem = draft ? programSaveProblem(draft) : null;
  const canSave = draft !== null && saveProblem === null;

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

  if (clientsQuery.isLoading) return <PageSkeleton />;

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
          onChange={event => {
            if (unsaved && !window.confirm("You have an unsaved draft. Switch client and lose it?")) return;
            setSelectedId(Number(event.target.value));
          }}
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

        {selectedId !== null && detailQuery.isLoading && (
          <div className="mt-5 space-y-3 border-t border-border pt-5" role="status">
            <span className="sr-only">Loading the client's brief…</span>
            <Skeleton className="h-10" />
            <Skeleton className="h-24" />
          </div>
        )}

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
                    maxLength={160}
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
                    maxLength={255}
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
                    maxLength={1000}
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
                    maxLength={1000}
                    value={instructions}
                    onChange={event => setInstructions(event.target.value)}
                    placeholder="e.g. keep it to 45 minutes, more posterior chain"
                  />
                </div>
                <p className="text-xs text-soft sm:col-span-2">
                  This brief is sent to the AI (never the client's name), so don't type names here. {BETA_DATA_NOTICE.replace(/^Beta: please use first names or initials only\. /, "")}
                </p>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-border pt-5">
              <button
                type="button"
                onClick={generateNow}
                disabled={!canGenerate}
                className="tap flex items-center gap-2 rounded-xl bg-lime px-4 py-2.5 text-sm font-semibold text-lime-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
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
                className="tap rounded-xl border border-border px-3.5 py-2 text-sm font-semibold text-soft transition-colors hover:text-foreground disabled:opacity-50"
              >
                {unsaved ? "Save draft" : "Saved"}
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
                className="tap flex items-center gap-1.5 rounded-xl bg-lime px-3.5 py-2 text-sm font-semibold text-lime-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" />
                {save.isPending ? "Saving…" : `Assign to ${client?.name ?? "client"}`}
              </button>
            </div>
          </div>

          {draft && saveProblem && (
            <p role="status" className="mt-3 rounded-xl border border-warn/35 bg-warn/10 px-3 py-2 text-xs text-warn">
              {saveProblem}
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
                  maxLength={PROGRAM_LIMITS.title}
                  onChange={event => editDraft({ ...draft, title: event.target.value })}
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
                  maxLength={PROGRAM_LIMITS.summary}
                  onChange={event => editDraft({ ...draft, summary: event.target.value })}
                />
              </div>
            </div>

            {draft.days.map(day => (
              <div key={day.id} className="rounded-2xl border border-border bg-white/3 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    aria-label="Day label"
                    maxLength={PROGRAM_LIMITS.dayLabel}
                    className="field w-28 shrink-0 font-semibold"
                    value={day.day}
                    onChange={event => updateDay(day.id, { day: event.target.value })}
                  />
                  <input
                    aria-label="Day focus (optional)"
                    maxLength={PROGRAM_LIMITS.focus}
                    className="field min-w-0 flex-1"
                    value={day.focus}
                    placeholder="Focus (optional), e.g. Lower body"
                    onChange={event => updateDay(day.id, { focus: event.target.value })}
                  />
                  <button
                    type="button"
                    onClick={() => removeDay(day.id)}
                    aria-label={`Remove ${day.day}`}
                    className="tap flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border text-soft transition-colors hover:text-danger"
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
                        maxLength={PROGRAM_LIMITS.exerciseName}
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
                        max={PROGRAM_LIMITS.sets}
                        className="field tnum"
                        value={exercise.sets}
                        onChange={event =>
                          updateExercise(day.id, exercise.id, {
                            sets: Math.min(PROGRAM_LIMITS.sets, Math.max(1, Number(event.target.value) || 1)),
                          })
                        }
                      />
                      <input
                        aria-label="Reps"
                        maxLength={PROGRAM_LIMITS.reps}
                        className="field"
                        value={exercise.reps}
                        onChange={event =>
                          updateExercise(day.id, exercise.id, { reps: event.target.value })
                        }
                      />
                      <input
                        aria-label="Note"
                        maxLength={PROGRAM_LIMITS.notes}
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
                        className="tap flex h-9 w-9 items-center justify-center rounded-xl border border-border text-soft transition-colors hover:text-danger"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => addExercise(day.id)}
                    disabled={day.exercises.length >= PROGRAM_LIMITS.exercisesPerDay}
                    className="tap flex items-center disabled:opacity-50 gap-1.5 rounded-xl border border-dashed border-border px-3 py-1.5 text-xs font-semibold text-soft transition-colors hover:text-foreground"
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
              disabled={draft.days.length >= PROGRAM_LIMITS.days}
              className="tap flex items-center disabled:opacity-50 gap-1.5 rounded-xl border border-dashed border-border px-3 py-2 text-xs font-semibold text-soft transition-colors hover:text-foreground"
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
                maxLength={PROGRAM_LIMITS.coachNotes}
                onChange={event => editDraft({ ...draft, coachNotes: event.target.value })}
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

      {!client && !clientsQuery.isLoading && selectedId === null && (
        <section className="card-surface">
          {clients.length === 0 ? (
            <EmptyState
              icon={UserPlus}
              title="Add a client first"
              action={
                <button type="button" onClick={() => navigate("/dashboard")} className="tap rounded-xl bg-lime px-4 py-2 text-sm font-semibold text-lime-foreground">
                  Go to Add client
                </button>
              }
            >
              Programs are built from a client's goal, schedule, equipment and injury notes. Add one on the dashboard, then come back.
            </EmptyState>
          ) : (
            <EmptyState
              icon={Wand2}
              title="Choose a client to begin"
              action={
                <button type="button" onClick={() => setSelectedId(clients[0].id)} className="tap rounded-xl bg-lime px-4 py-2 text-sm font-semibold text-lime-foreground">
                  Start with {clients[0].name}
                </button>
              }
            >
              Their goal, experience, schedule, equipment and injury notes load straight into the brief, then one button writes the first draft.
            </EmptyState>
          )}
        </section>
      )}
    </div>
  );
}
