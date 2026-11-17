import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import {
  DEFAULT_QUESTIONS,
  MAX_HINT,
  MAX_LABEL,
  MAX_QUESTIONS,
  MAX_SCALE_LABEL,
  QUESTION_TYPE_LABEL,
  ROLE_INFO,
  missingRoles,
  validateQuestions,
  type CheckInQuestion,
  type QuestionType,
} from "@shared/checkInForm";
import { AlertTriangle, ArrowDown, ArrowLeft, ArrowUp, ListChecks, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Link } from "wouter";

function newQuestion(type: QuestionType): CheckInQuestion {
  return {
    id: `q-${Math.random().toString(36).slice(2, 10)}`,
    type,
    label: "",
    hint: "",
    required: false,
    role: null,
    ...(type === "scale" ? { lowLabel: "Low", highLabel: "High" } : {}),
  };
}

function QuestionEditor({
  question,
  index,
  count,
  onChange,
  onMove,
  onRemove,
}: {
  question: CheckInQuestion;
  index: number;
  count: number;
  onChange: (patch: Partial<CheckInQuestion>) => void;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
}) {
  const role = question.role ? ROLE_INFO[question.role] : null;
  const id = `qe-${question.id}`;
  return (
    <li className="card-surface p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="tnum flex h-6 w-6 items-center justify-center rounded-full bg-lime-soft text-[11px] font-bold text-lime">{index + 1}</span>
        <span className="rounded-full border border-border px-2 py-0.5 text-[11px] font-semibold text-soft">{QUESTION_TYPE_LABEL[question.type]}</span>
        {role && <span className="text-[11px] text-soft">Standard question · feeds {role.feeds}</span>}
        <span className="ml-auto flex gap-1">
          <button type="button" aria-label={`Move question ${index + 1} up`} disabled={index === 0} onClick={() => onMove(-1)} className="rounded-lg border border-border p-1.5 text-soft hover:text-foreground disabled:opacity-30">
            <ArrowUp className="h-3.5 w-3.5" />
          </button>
          <button type="button" aria-label={`Move question ${index + 1} down`} disabled={index === count - 1} onClick={() => onMove(1)} className="rounded-lg border border-border p-1.5 text-soft hover:text-foreground disabled:opacity-30">
            <ArrowDown className="h-3.5 w-3.5" />
          </button>
          <button type="button" aria-label={`Remove question ${index + 1}`} onClick={onRemove} className="rounded-lg border border-border p-1.5 text-soft hover:text-danger">
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </span>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="sm:col-span-2">
          <span className="label-caps">Question</span>
          <input id={id} className="field mt-1.5" maxLength={MAX_LABEL} value={question.label} placeholder="e.g. Did you hit your step goal most days?" onChange={event => onChange({ label: event.target.value })} />
        </label>
        <label className={question.type === "scale" ? "sm:col-span-2" : "sm:col-span-2"}>
          <span className="label-caps">Hint (optional)</span>
          <input className="field mt-1.5" maxLength={MAX_HINT} value={question.hint} placeholder="Shown under the question" onChange={event => onChange({ hint: event.target.value })} />
        </label>
        {question.type === "scale" && (
          <>
            <label>
              <span className="label-caps">Word under 1</span>
              <input className="field mt-1.5" maxLength={MAX_SCALE_LABEL} value={question.lowLabel ?? ""} onChange={event => onChange({ lowLabel: event.target.value })} />
            </label>
            <label>
              <span className="label-caps">Word under 5</span>
              <input className="field mt-1.5" maxLength={MAX_SCALE_LABEL} value={question.highLabel ?? ""} onChange={event => onChange({ highLabel: event.target.value })} />
            </label>
          </>
        )}
        {(question.type === "text" || question.type === "yesno") && (
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input type="checkbox" checked={question.required} onChange={event => onChange({ required: event.target.checked })} className="h-4 w-4 accent-[var(--brand-lime)]" />
            The client must answer this one
          </label>
        )}
      </div>
    </li>
  );
}

export default function CheckInFormEditor() {
  const utils = trpc.useUtils();
  const formQuery = trpc.checkInForm.get.useQuery();
  const [questions, setQuestions] = useState<CheckInQuestion[] | null>(null);
  const [dirty, setDirty] = useState(false);
  const [newType, setNewType] = useState<QuestionType>("scale");

  useEffect(() => {
    if (formQuery.data && !dirty) setQuestions(formQuery.data.questions);
  }, [formQuery.data, dirty]);

  const done = (message: string) => () => {
    setDirty(false);
    void utils.checkInForm.get.invalidate();
    void utils.attention.week.invalidate();
    toast.success(message);
  };
  const save = trpc.checkInForm.save.useMutation({ onSuccess: done("Check-in form saved. Clients see it the next time they open their link."), onError: error => toast.error(error.message) });
  const reset = trpc.checkInForm.reset.useMutation({ onSuccess: done("Back to the five standard questions."), onError: error => toast.error(error.message) });

  if (formQuery.isLoading || !questions) {
    return <div className="shimmer h-96 rounded-2xl" />;
  }

  const update = (next: CheckInQuestion[]) => {
    setQuestions(next);
    setDirty(true);
  };
  const missing = missingRoles(questions);
  const errors = validateQuestions(questions);

  return (
    <div className="space-y-5">
      <Link href="/check-ins" className="inline-flex items-center gap-1.5 text-xs font-semibold text-soft hover:text-foreground">
        <ArrowLeft className="h-3.5 w-3.5" /> Check-ins
      </Link>
      <header className="animate-rise">
        <div className="pulse-rule mb-4" />
        <h1 className="flex items-center gap-2 text-2xl font-semibold sm:text-[28px]">
          <ListChecks className="h-6 w-6 text-lime" /> Your check-in questions
        </h1>
        <p className="mt-2 text-sm text-soft">
          Every client gets the same form. Reorder, reword, add your own or remove one. Up to {MAX_QUESTIONS} questions; the consent
          line and spam protection are always included.
        </p>
      </header>

      {missing.length > 0 && (
        <div className="rounded-xl border border-warn/40 bg-warn/10 px-4 py-3 text-sm text-warn" role="status">
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="h-4 w-4" /> Some checks will show "Not enough data"
          </div>
          <ul className="mt-1 space-y-0.5 text-xs">
            {missing.map(role => (
              <li key={role}>
                Without the {ROLE_INFO[role].check.toLowerCase()} question, {ROLE_INFO[role].feeds} can't run.{" "}
                <button
                  type="button"
                  onClick={() => update([...questions, DEFAULT_QUESTIONS.find(question => question.role === role)!])}
                  className="font-semibold underline-offset-2 hover:underline"
                >
                  Add it back
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <ol className="space-y-3">
        {questions.map((question, index) => (
          <QuestionEditor
            key={question.id}
            question={question}
            index={index}
            count={questions.length}
            onChange={patch => update(questions.map(item => (item.id === question.id ? { ...item, ...patch } : item)))}
            onMove={direction => {
              const next = [...questions];
              [next[index], next[index + direction]] = [next[index + direction], next[index]];
              update(next);
            }}
            onRemove={() => {
              const warning = question.role
                ? `Remove “${question.label}”? ${ROLE_INFO[question.role].feeds[0].toUpperCase()}${ROLE_INFO[question.role].feeds.slice(1)} will show "Not enough data" until you add it back.`
                : `Remove “${question.label || "this question"}”? Answers already sent are kept.`;
              if (window.confirm(warning)) update(questions.filter(item => item.id !== question.id));
            }}
          />
        ))}
      </ol>

      <div className="card-surface flex flex-wrap items-center gap-2 p-4">
        <label className="text-sm font-semibold" htmlFor="new-type">
          Add a question
        </label>
        <select id="new-type" className="field max-w-[12rem] py-1.5 text-sm" value={newType} onChange={event => setNewType(event.target.value as QuestionType)}>
          {(Object.keys(QUESTION_TYPE_LABEL) as QuestionType[]).map(type => (
            <option key={type} value={type}>
              {QUESTION_TYPE_LABEL[type]}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={questions.length >= MAX_QUESTIONS}
          onClick={() => update([...questions, newQuestion(newType)])}
          className="flex items-center gap-1.5 rounded-xl border border-lime/40 bg-lime-soft px-3 py-2 text-xs font-semibold text-lime disabled:opacity-40"
        >
          <Plus className="h-3.5 w-3.5" /> Add
        </button>
        {questions.length >= MAX_QUESTIONS && <span className="text-xs text-soft">That's the maximum of {MAX_QUESTIONS}.</span>}
      </div>

      <div className="sticky bottom-20 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-[#0E1526]/95 p-3 backdrop-blur lg:bottom-4">
        <button
          type="button"
          disabled={reset.isPending || (formQuery.data?.isDefault && !dirty)}
          onClick={() => window.confirm("Go back to the five standard questions? Your own questions are removed from the form (answers already sent are kept).") && reset.mutate()}
          className="flex items-center gap-1.5 text-xs font-semibold text-soft hover:text-foreground disabled:opacity-40"
        >
          <RotateCcw className="h-3.5 w-3.5" /> Reset to default
        </button>
        <span className={cn("text-xs", errors.length ? "text-danger" : dirty ? "text-warn" : "text-soft")}>
          {errors.length ? errors[0] : dirty ? "Unsaved changes" : "Saved"}
        </span>
        <button
          type="button"
          disabled={!dirty || errors.length > 0 || save.isPending}
          onClick={() => save.mutate({ questions })}
          className="rounded-xl bg-lime px-4 py-2 text-sm font-semibold text-lime-foreground disabled:opacity-40"
        >
          {save.isPending ? "Saving…" : "Save form"}
        </button>
      </div>
    </div>
  );
}
