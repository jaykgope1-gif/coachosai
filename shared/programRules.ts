/**
 * What a saved program may contain. One list for the server's input check,
 * the clean-up of AI drafts and the editor, so a draft the coach sees can
 * always be saved. Plain data and functions: imported by browser and server.
 */
export const PROGRAM_LIMITS = {
  title: 200,
  summary: 2000,
  coachNotes: 2000,
  days: 7,
  dayLabel: 60,
  focus: 120,
  exercisesPerDay: 20,
  exerciseName: 160,
  sets: 20,
  reps: 40,
  notes: 300,
} as const;

type DraftExercise = { name: string; sets: number; reps: string; notes: string };
type DraftDay = { day: string; focus: string; exercises: DraftExercise[] };
type Draft = { title: string; summary: string; coachNotes: string; days: DraftDay[] };

const clip = (value: unknown, max: number) => String(value ?? "").trim().slice(0, max);

/**
 * Trims an AI draft to what the server accepts: at most 7 days and 20
 * exercises a day, every text within its limit, 1–20 sets, and a label for
 * every day. The model is asked for less; this makes sure an odd reply still saves.
 */
export function fitProgramToLimits<T extends Draft>(draft: T): T {
  const L = PROGRAM_LIMITS;
  return {
    ...draft,
    title: clip(draft.title, L.title) || "Weekly program",
    summary: clip(draft.summary, L.summary),
    coachNotes: clip(draft.coachNotes, L.coachNotes),
    days: draft.days.slice(0, L.days).map((day, index) => ({
      ...day,
      day: clip(day.day, L.dayLabel) || `Day ${index + 1}`,
      focus: clip(day.focus, L.focus),
      exercises: day.exercises.slice(0, L.exercisesPerDay).map(exercise => ({
        ...exercise,
        name: clip(exercise.name, L.exerciseName),
        sets: Math.min(L.sets, Math.max(1, Math.round(Number(exercise.sets)) || 3)),
        reps: clip(exercise.reps, L.reps) || "8-10",
        notes: clip(exercise.notes, L.notes),
      })),
    })),
  };
}

/**
 * The first thing stopping a draft from being saved, in words a coach can act
 * on ("Day 2: exercise 3 needs a name."), or null when it can be saved.
 */
export function programSaveProblem(draft: Draft): string | null {
  const L = PROGRAM_LIMITS;
  if (draft.days.length === 0) return "Add at least one training day.";
  if (draft.days.length > L.days) return `A program can have at most ${L.days} training days.`;
  for (const [index, day] of draft.days.entries()) {
    const where = day.day.trim() || `Day ${index + 1}`;
    if (!day.day.trim()) return `Training day ${index + 1} needs a name, e.g. "Day ${index + 1}".`;
    if (day.exercises.length === 0) return `${where}: add at least one exercise, or remove the day.`;
    if (day.exercises.length > L.exercisesPerDay) return `${where}: at most ${L.exercisesPerDay} exercises.`;
    const unnamed = day.exercises.findIndex(exercise => !exercise.name.trim());
    if (unnamed !== -1) return `${where}: exercise ${unnamed + 1} needs a name.`;
    const noReps = day.exercises.findIndex(exercise => !exercise.reps.trim());
    if (noReps !== -1) return `${where}: exercise ${noReps + 1} needs reps, e.g. "8-10".`;
  }
  return null;
}
