import { BrandMark } from "@/components/AppShell";
import { ClientPageHeader } from "@/components/ClientPageHeader";
import { LegalLinks } from "@/components/LegalLinks";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { CheckCircle2, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "wouter";
import { MAX_TEXT_ANSWER, numberMax, type CheckInQuestion } from "@shared/checkInForm";

function Scale({
  value,
  onChange,
  lowLabel,
  highLabel,
  idPrefix,
}: {
  value: number;
  onChange: (next: number) => void;
  lowLabel: string;
  highLabel: string;
  idPrefix: string;
}) {
  return (
    <div>
      <div className="grid grid-cols-5 gap-2">
        {[1, 2, 3, 4, 5].map(score => (
          <button
            key={score}
            id={`${idPrefix}-${score}`}
            type="button"
            onClick={() => onChange(score)}
            aria-pressed={value === score}
            className={cn(
              "tnum rounded-xl border py-3 text-sm font-semibold transition-colors",
              value === score
                ? "border-lime bg-lime text-lime-foreground"
                : "border-border bg-white/4 text-soft hover:text-foreground"
            )}
          >
            {score}
          </button>
        ))}
      </div>
      <div className="mt-1.5 flex justify-between text-[11px] text-soft">
        <span>{lowLabel}</span>
        <span>{highLabel}</span>
      </div>
    </div>
  );
}

type AnswerValue = number | string | boolean | null;
type Draft = Record<string, AnswerValue>;

/** A fresh answer for each question: scales start at 3, numbers at 0, text empty, yes/no unanswered. */
function startingAnswers(questions: CheckInQuestion[]): Draft {
  return Object.fromEntries(
    questions.map(question => [question.id, question.type === "scale" ? 3 : question.type === "number" ? 0 : question.type === "text" ? "" : null])
  );
}

/** Unsent answers stay on the client's phone, so a failed send or a refresh loses nothing. */
function readDraft(key: string, questions: CheckInQuestion[]): Draft {
  const answers = startingAnswers(questions);
  try {
    const raw = window.localStorage.getItem(key);
    const saved = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    for (const question of questions) {
      const value = saved[question.id];
      if (question.type === "scale" && Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 5) answers[question.id] = value as number;
      if (question.type === "number" && Number.isInteger(value) && (value as number) >= 0) answers[question.id] = Math.min(value as number, numberMax(question));
      if (question.type === "text" && typeof value === "string") answers[question.id] = value.slice(0, MAX_TEXT_ANSWER);
      if (question.type === "yesno" && typeof value === "boolean") answers[question.id] = value;
    }
  } catch {
    // Unreadable draft: start fresh.
  }
  return answers;
}

function writeDraft(key: string, draft: Draft | null) {
  try {
    if (draft) window.localStorage.setItem(key, JSON.stringify(draft));
    else window.localStorage.removeItem(key);
  } catch {
    // Private browsing or storage switched off: the form still works, just without a saved draft.
  }
}

const NUMBER_WORDS = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve"];

function QuestionField({ question, value, onChange }: { question: CheckInQuestion; value: AnswerValue; onChange: (next: AnswerValue) => void }) {
  const id = `q-${question.id}`;
  const optional = (question.type === "text" || question.type === "yesno") && !question.required;
  return (
    <div className="card-surface p-4">
      <label className="text-sm font-semibold" htmlFor={question.type === "scale" || question.type === "yesno" ? undefined : id} id={`${id}-label`}>
        {question.label}
        {optional && <span className="ml-1.5 text-xs font-normal text-soft">(optional)</span>}
      </label>
      {question.hint && question.type !== "text" && <p className="mt-1 text-xs text-soft">{question.hint}</p>}
      <div className="mt-3">
        {question.type === "scale" && (
          <Scale
            idPrefix={id}
            value={Number(value)}
            onChange={onChange}
            lowLabel={question.lowLabel || "Low"}
            highLabel={question.highLabel || "High"}
          />
        )}
        {question.type === "number" && (
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="One less"
              onClick={() => onChange(Math.max(0, Number(value) - 1))}
              className="h-11 w-11 rounded-xl border border-border text-lg font-semibold text-soft transition-colors hover:text-foreground"
            >
              −
            </button>
            <input
              id={id}
              type="number"
              min={0}
              max={numberMax(question)}
              className="field tnum text-center text-lg font-semibold"
              value={Number(value)}
              onChange={event => onChange(Math.max(0, Math.min(numberMax(question), Number(event.target.value) || 0)))}
            />
            <button
              type="button"
              aria-label="One more"
              onClick={() => onChange(Math.min(numberMax(question), Number(value) + 1))}
              className="h-11 w-11 rounded-xl border border-border text-lg font-semibold text-soft transition-colors hover:text-foreground"
            >
              +
            </button>
          </div>
        )}
        {question.type === "text" && (
          <textarea
            id={id}
            rows={3}
            maxLength={MAX_TEXT_ANSWER}
            required={question.required}
            className="field resize-y"
            placeholder={question.hint || undefined}
            value={String(value ?? "")}
            onChange={event => onChange(event.target.value)}
          />
        )}
        {question.type === "yesno" && (
          <div className="grid grid-cols-2 gap-2" role="group" aria-labelledby={`${id}-label`}>
            {[true, false].map(option => (
              <button
                key={String(option)}
                type="button"
                onClick={() => onChange(value === option ? null : option)}
                aria-pressed={value === option}
                className={cn(
                  "rounded-xl border py-3 text-sm font-semibold transition-colors",
                  value === option ? "border-lime bg-lime text-lime-foreground" : "border-border bg-white/4 text-soft hover:text-foreground"
                )}
              >
                {option ? "Yes" : "No"}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function CheckInForm({
  token,
  clientName,
  coachName,
  coachLogo,
  daysPerWeek,
  questions,
}: {
  token: string;
  clientName: string;
  coachName: string;
  coachLogo: string | null;
  daysPerWeek: number;
  questions: CheckInQuestion[];
}) {
  const draftKey = `coachos-checkin-draft:${token}`;
  const [answers, setAnswers] = useState<Draft>(() => readDraft(draftKey, questions));
  const [website, setWebsite] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [missing, setMissing] = useState<string | null>(null);

  useEffect(() => {
    if (!submitted) writeDraft(draftKey, answers);
  }, [draftKey, submitted, answers]);

  const submit = trpc.checkIns.submit.useMutation({
    onSuccess: () => {
      writeDraft(draftKey, null);
      setSubmitted(true);
    },
  });

  const first = clientName.split(" ")[0];
  const count = questions.length;

  if (submitted) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5">
        <div className="card-surface animate-rise p-6 text-center">
          <CheckCircle2 className="mx-auto h-8 w-8 text-lime" />
          <h1 className="mt-4 text-lg font-semibold">Thanks, {first}</h1>
          <p className="mt-2 text-sm text-soft">
            Your check-in is with {coachName}. They will see it summarised with anything that
            needs attention flagged, so nothing gets missed.
          </p>
          <button
            type="button"
            onClick={() => {
              setSubmitted(false);
              setAnswers(startingAnswers(questions));
            }}
            className="mt-5 rounded-xl border border-border px-4 py-2 text-sm font-semibold text-soft transition-colors hover:text-foreground"
          >
            Submit another check-in
          </button>
          <Link href={`/log/${token}`} className="mt-4 block text-sm font-semibold text-lime">
            Log your weight and lifts →
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto min-h-dvh w-full max-w-lg px-5 py-8">
      <ClientPageHeader coachName={coachName} coachLogo={coachLogo} label="Weekly check-in" />
      <header className="mt-6">
        <h1 className="mt-2 text-2xl font-semibold">
          {count === 1 ? "One quick question" : `${NUMBER_WORDS[count] ?? count} quick questions`}, {first}.
        </h1>
        <p className="mt-2 text-sm text-soft">
          It takes about a minute. Your answers go straight to your coach. Your plan has {daysPerWeek}{" "}
          {daysPerWeek === 1 ? "session" : "sessions"} a week.
        </p>
        <Link href={`/log/${token}`} className="tap mt-3 inline-block text-sm font-semibold text-lime">
          Log your weight and lifts instead →
        </Link>
      </header>

      <form
        className="mt-6 space-y-5"
        onSubmit={event => {
          event.preventDefault();
          const unanswered = questions.find(question => question.type === "yesno" && question.required && answers[question.id] === null);
          setMissing(unanswered ? `Please answer “${unanswered.label}”.` : null);
          if (unanswered) return;
          submit.mutate({
            token,
            consent: true,
            website,
            answers: Object.fromEntries(Object.entries(answers).map(([id, value]) => [id, typeof value === "string" ? value.trim() : value])),
          });
        }}
      >
        {questions.map(question => (
          <QuestionField
            key={question.id}
            question={question}
            value={answers[question.id] ?? null}
            onChange={next => setAnswers(current => ({ ...current, [question.id]: next }))}
          />
        ))}

        {(missing || submit.error) && (
          <p className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger" role="alert">
            {missing ?? submit.error?.message}
            {!missing && <span className="mt-1 block text-xs text-soft">Your answers are saved on this phone. Tap send again in a minute.</span>}
          </p>
        )}

        <button
          type="submit"
          disabled={submit.isPending}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-lime px-4 py-3.5 text-sm font-semibold text-lime-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
        >
          {submit.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
          {submit.isPending ? "Sending to your coach…" : "Send my check-in"}
        </button>
        <label className="sr-only" htmlFor="website">
          Leave this field blank
        </label>
        <input
          id="website"
          tabIndex={-1}
          autoComplete="off"
          value={website}
          onChange={event => setWebsite(event.target.value)}
          className="absolute -left-[9999px] h-px w-px opacity-0"
          aria-hidden="true"
        />
        <p className="-mt-3 text-center text-[11px] text-soft">Your coach will see these answers. This is a beta product.</p>
        <p className="pb-6 text-center text-[11px] text-soft">
          CoachOS AI (Beta) · your coach reads a short AI summary of this, never a robot reply.
        </p>
        <LegalLinks className="pb-6" />
      </form>
    </div>
  );
}

export default function ClientCheckIn({ token }: { token: string }) {
  const formQuery = trpc.checkIns.form.useQuery({ token });

  if (formQuery.isLoading) {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-lime" />
      </div>
    );
  }

  if (formQuery.error || !formQuery.data) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5">
        <div className="card-surface p-6 text-center">
          <BrandMark compact />
          <h1 className="mt-5 text-lg font-semibold">This link isn't active</h1>
          <p className="mt-2 text-sm text-soft">
            {formQuery.error?.message ??
              "Ask your coach for a fresh check-in link and try again."}
          </p>
        </div>
      </div>
    );
  }

  return <CheckInForm token={token} {...formQuery.data} />;
}
