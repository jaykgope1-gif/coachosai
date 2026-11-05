import { BrandMark } from "@/components/AppShell";
import { LegalLinks } from "@/components/LegalLinks";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { CheckCircle2, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "wouter";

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

type Draft = { energy: number; sessionsCompleted: number; sleep: number; pain: string; helpRequest: string };

/** Unsent answers stay on the client's phone, so a failed send or a refresh loses nothing. */
function readDraft(key: string): Partial<Draft> {
  try {
    const raw = window.localStorage.getItem(key);
    const value = raw ? (JSON.parse(raw) as Partial<Draft>) : {};
    return {
      energy: Number.isInteger(value.energy) ? value.energy : undefined,
      sessionsCompleted: Number.isInteger(value.sessionsCompleted) ? value.sessionsCompleted : undefined,
      sleep: Number.isInteger(value.sleep) ? value.sleep : undefined,
      pain: typeof value.pain === "string" ? value.pain : undefined,
      helpRequest: typeof value.helpRequest === "string" ? value.helpRequest : undefined,
    };
  } catch {
    return {};
  }
}

function writeDraft(key: string, draft: Draft | null) {
  try {
    if (draft) window.localStorage.setItem(key, JSON.stringify(draft));
    else window.localStorage.removeItem(key);
  } catch {
    // Private browsing or storage switched off: the form still works, just without a saved draft.
  }
}

export default function ClientCheckIn({ token }: { token: string }) {
  const formQuery = trpc.checkIns.form.useQuery({ token });
  const draftKey = `coachos-checkin-draft:${token}`;
  const [initial] = useState(() => readDraft(draftKey));
  const [energy, setEnergy] = useState(initial.energy ?? 3);
  const [sessionsCompleted, setSessionsCompleted] = useState(initial.sessionsCompleted ?? 0);
  const [sleep, setSleep] = useState(initial.sleep ?? 3);
  const [pain, setPain] = useState(initial.pain ?? "");
  const [helpRequest, setHelpRequest] = useState(initial.helpRequest ?? "");
  const [website, setWebsite] = useState("");
  const [consent, setConsent] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (!submitted) writeDraft(draftKey, { energy, sessionsCompleted, sleep, pain, helpRequest });
  }, [draftKey, submitted, energy, sessionsCompleted, sleep, pain, helpRequest]);

  const submit = trpc.checkIns.submit.useMutation({
    onSuccess: () => {
      writeDraft(draftKey, null);
      setSubmitted(true);
    },
  });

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

  const { clientName, coachName, daysPerWeek } = formQuery.data;

  if (submitted) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5">
        <div className="card-surface animate-rise p-6 text-center">
          <CheckCircle2 className="mx-auto h-8 w-8 text-lime" />
          <h1 className="mt-4 text-lg font-semibold">Thanks, {clientName.split(" ")[0]}</h1>
          <p className="mt-2 text-sm text-soft">
            Your check-in is with {coachName}. They will see it summarised with anything that
            needs attention flagged, so it's easy for them to spot.
          </p>
          <button
            type="button"
            onClick={() => {
              setSubmitted(false);
              setPain("");
              setHelpRequest("");
              setEnergy(3);
              setSleep(3);
              setSessionsCompleted(0);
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
      <BrandMark compact />
      <header className="mt-6">
        <p className="label-caps">{coachName} · weekly check-in</p>
        <h1 className="mt-2 text-2xl font-semibold">
          Five quick questions, {clientName.split(" ")[0]}.
        </h1>
        <p className="mt-2 text-sm text-soft">
          It takes about a minute. Your answers go straight to your coach. Your plan has {daysPerWeek}{" "}
          {daysPerWeek === 1 ? "session" : "sessions"} a week.
        </p>
        <Link href={`/log/${token}`} className="mt-3 inline-block text-sm font-semibold text-lime">
          Log your weight and lifts instead →
        </Link>
      </header>

      <form
        className="mt-6 space-y-5"
        onSubmit={event => {
          event.preventDefault();
          submit.mutate({
            token,
            // Sent as the client ticked it: the server refuses a check-in without it.
            consent: consent as true,
            website,
            answers: {
              energy,
              sessionsCompleted,
              sleep,
              pain: pain.trim(),
              helpRequest: helpRequest.trim(),
            },
          });
        }}
      >
        <div className="card-surface p-4">
          <label className="text-sm font-semibold">How was your energy this week?</label>
          <div className="mt-3">
            <Scale
              idPrefix="energy"
              value={energy}
              onChange={setEnergy}
              lowLabel="Drained"
              highLabel="Great"
            />
          </div>
        </div>

        <div className="card-surface p-4">
          <label className="text-sm font-semibold" htmlFor="sessions">
            How many sessions did you complete?
          </label>
          <div className="mt-3 flex items-center gap-3">
            <button
              type="button"
              aria-label="One fewer session"
              onClick={() => setSessionsCompleted(value => Math.max(0, value - 1))}
              className="h-11 w-11 rounded-xl border border-border text-lg font-semibold text-soft transition-colors hover:text-foreground"
            >
              −
            </button>
            <input
              id="sessions"
              type="number"
              min={0}
              max={30}
              className="field tnum text-center text-lg font-semibold"
              value={sessionsCompleted}
              onChange={event =>
                setSessionsCompleted(
                  Math.max(0, Math.min(30, Number(event.target.value) || 0))
                )
              }
            />
            <button
              type="button"
              aria-label="One more session"
              onClick={() => setSessionsCompleted(value => Math.min(30, value + 1))}
              className="h-11 w-11 rounded-xl border border-border text-lg font-semibold text-soft transition-colors hover:text-foreground"
            >
              +
            </button>
          </div>
        </div>

        <div className="card-surface p-4">
          <label className="text-sm font-semibold">How well did you sleep?</label>
          <div className="mt-3">
            <Scale
              idPrefix="sleep"
              value={sleep}
              onChange={setSleep}
              lowLabel="Poorly"
              highLabel="Excellent"
            />
          </div>
        </div>

        <div className="card-surface p-4">
          <label className="text-sm font-semibold" htmlFor="pain">
            Any pain, niggles or injuries?
          </label>
          <textarea
            id="pain"
            rows={3}
            className="field mt-3 resize-y"
            placeholder="“None” is a fine answer."
            value={pain}
            onChange={event => setPain(event.target.value)}
          />
        </div>

        <div className="card-surface p-4">
          <label className="text-sm font-semibold" htmlFor="help">
            What's one thing you want help with next week?
          </label>
          <textarea
            id="help"
            rows={3}
            className="field mt-3 resize-y"
            placeholder="One line is plenty."
            value={helpRequest}
            onChange={event => setHelpRequest(event.target.value)}
          />
        </div>

        {submit.error && (
          <p className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">
            {submit.error.message}
            <span className="mt-1 block text-xs text-soft">Your answers are saved on this phone. Tap send again in a minute.</span>
          </p>
        )}

        <label className="flex items-start gap-3 rounded-xl border border-border px-3 py-3 text-sm">
          <input
            type="checkbox"
            required
            className="mt-0.5 h-4 w-4 accent-lime"
            checked={consent}
            onChange={event => setConsent(event.target.checked)}
          />
          <span>
            I'm happy for my coach to see these answers, and for a short summary of them to be written by AI (Google
            Gemini, which never gets my name). See <Link href="/privacy" className="font-semibold text-lime">Privacy</Link>.
          </span>
        </label>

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
        <p className="-mt-3 text-center text-[11px] text-soft">This is a beta product.</p>
        <p className="pb-6 text-center text-[11px] text-soft">
          CoachOS AI (Beta) · your coach reads a short AI summary of this, never a robot reply.
        </p>
        <LegalLinks className="pb-6" />
      </form>
    </div>
  );
}
