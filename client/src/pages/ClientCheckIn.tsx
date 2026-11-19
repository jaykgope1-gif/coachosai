import { LogoMark } from "@/components/Brand";
import { ClientPageHeader } from "@/components/ClientPageHeader";
import { LegalLinks } from "@/components/LegalLinks";
import { ClientPageSkeleton } from "@/components/Skeletons";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { CHECKIN_TEXT_MAX, checkInConsentText } from "@shared/const";
import { CheckCircle2, Flame, Loader2, Minus, Plus, Send } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { Link } from "wouter";

/** A 1–5 answer as five big buttons (56px tall), with the ends of the scale spelled out. */
function Scale({
  value,
  onChange,
  lowLabel,
  highLabel,
  labelledBy,
}: {
  value: number;
  onChange: (next: number) => void;
  lowLabel: string;
  highLabel: string;
  labelledBy: string;
}) {
  return (
    <div role="group" aria-labelledby={labelledBy}>
      <div className="grid grid-cols-5 gap-2">
        {[1, 2, 3, 4, 5].map(score => (
          <button
            key={score}
            type="button"
            onClick={() => onChange(score)}
            aria-pressed={value === score}
            aria-label={`${score} out of 5${score === 1 ? `, ${lowLabel}` : score === 5 ? `, ${highLabel}` : ""}`}
            className={cn(
              "tnum h-14 rounded-xl border text-lg font-semibold transition-colors",
              value === score
                ? "border-lime bg-lime text-lime-foreground"
                : "border-white/15 bg-white/5 text-foreground active:bg-white/10"
            )}
          >
            {score}
          </button>
        ))}
      </div>
      <div className="mt-2 flex justify-between text-sm text-soft" aria-hidden="true">
        <span>1 · {lowLabel}</span>
        <span>{highLabel} · 5</span>
      </div>
    </div>
  );
}

/** A free-text answer with the server's length limit and a counter once it gets close. */
function TextAnswer({ id, label, placeholder, value, onChange }: { id: string; label: string; placeholder: string; value: string; onChange: (next: string) => void }) {
  const left = CHECKIN_TEXT_MAX - value.length;
  return (
    <div className="card-surface p-4">
      <label className="text-base font-semibold" htmlFor={id}>
        {label}
      </label>
      <textarea
        id={id}
        rows={3}
        maxLength={CHECKIN_TEXT_MAX}
        className="field mt-3 resize-y text-base"
        placeholder={placeholder}
        value={value}
        onChange={event => onChange(event.target.value)}
        aria-describedby={`${id}-count`}
      />
      <p id={`${id}-count`} className={cn("mt-1.5 text-right text-sm", left <= 50 ? "text-warn" : "sr-only")} aria-live="polite">
        {left <= 50 ? `${left} characters left` : `Up to ${CHECKIN_TEXT_MAX} characters`}
      </p>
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
      pain: typeof value.pain === "string" ? value.pain.slice(0, CHECKIN_TEXT_MAX) : undefined,
      helpRequest: typeof value.helpRequest === "string" ? value.helpRequest.slice(0, CHECKIN_TEXT_MAX) : undefined,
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
  // Asked every time and never pre-ticked or saved: POPIA consent for health information and the AI summary.
  const [consent, setConsent] = useState(false);
  const [consentMissing, setConsentMissing] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const energyLabel = useId();
  const sleepLabel = useId();

  useEffect(() => {
    if (!submitted) writeDraft(draftKey, { energy, sessionsCompleted, sleep, pain, helpRequest });
  }, [draftKey, submitted, energy, sessionsCompleted, sleep, pain, helpRequest]);

  const submit = trpc.checkIns.submit.useMutation({
    onSuccess: () => {
      writeDraft(draftKey, null);
      setSubmitted(true);
      window.scrollTo({ top: 0 });
    },
  });

  if (formQuery.isLoading) return <ClientPageSkeleton />;

  if (formQuery.error || !formQuery.data) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5">
        <div className="card-surface p-6 text-center">
          <LogoMark className="mx-auto h-10 w-10" />
          <h1 className="mt-5 text-xl font-semibold">This link isn't active</h1>
          <p className="mt-2 text-base text-soft">
            {formQuery.error?.message ?? "Ask your coach for a fresh check-in link and try again."}
          </p>
        </div>
      </div>
    );
  }

  const { clientName, coachName, daysPerWeek } = formQuery.data;
  const streak = submit.data?.streakWeeks ?? 0;
  const firstName = clientName.split(" ")[0];
  const coachFirstName = coachName.split(" ")[0];

  if (submitted) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5 py-8">
        <div className="card-surface animate-rise p-6 text-center">
          <CheckCircle2 className="mx-auto h-10 w-10 text-lime" aria-hidden="true" />
          <h1 className="mt-4 text-2xl font-semibold">Thanks, {firstName}!</h1>
          <p className="mt-2 text-base text-soft-light">
            Your check-in is with {coachName}. Anything that needs attention is flagged for them, so nothing gets missed.
          </p>
          {streak > 0 && (
            <p className="mt-4 flex items-center justify-center gap-2 rounded-xl bg-lime-soft px-3 py-2.5 text-base font-semibold text-lime">
              <Flame className="h-5 w-5" aria-hidden="true" />
              {streak === 1 ? "Week 1 of your streak. See you next week!" : `${streak} weeks in a row. Keep it going!`}
            </p>
          )}
          <Link href={`/log/${token}`} className="mt-6 flex min-h-12 items-center justify-center rounded-xl bg-lime px-4 text-base font-semibold text-lime-foreground">
            Log your weight and lifts
          </Link>
        </div>
        <button
          type="button"
          onClick={() => {
            setSubmitted(false);
            setPain("");
            setHelpRequest("");
            setEnergy(3);
            setSleep(3);
            setSessionsCompleted(0);
            setConsent(false);
          }}
          className="tap mx-auto mt-4 text-sm font-semibold text-soft underline-offset-4 hover:underline"
        >
          Need to send another one? Start a new check-in
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto min-h-dvh w-full max-w-lg px-5 pt-6">
      <ClientPageHeader coachName={coachName} context="weekly check-in" />
      <header className="mt-6">
        <h1 className="text-2xl leading-snug font-semibold">Hi {firstName}, five quick questions.</h1>
        <p className="mt-2 text-base text-soft-light">
          About a minute. Your answers go straight to {coachFirstName}. Your plan has {daysPerWeek}{" "}
          {daysPerWeek === 1 ? "session" : "sessions"} a week.
        </p>
      </header>

      <form
        id="check-in-form"
        className="mt-6 space-y-4 pb-36"
        onSubmit={event => {
          event.preventDefault();
          if (submit.isPending) return;
          if (!consent) {
            setConsentMissing(true);
            document.getElementById("consent")?.scrollIntoView({ behavior: "smooth", block: "center" });
            document.getElementById("consent")?.focus();
            return;
          }
          submit.mutate({
            token,
            consent: true,
            website,
            answers: { energy, sessionsCompleted, sleep, pain: pain.trim(), helpRequest: helpRequest.trim() },
          });
        }}
      >
        <div className="card-surface p-4">
          <p id={energyLabel} className="text-base font-semibold">
            How was your energy this week?
          </p>
          <div className="mt-3">
            <Scale labelledBy={energyLabel} value={energy} onChange={setEnergy} lowLabel="Drained" highLabel="Great" />
          </div>
        </div>

        <div className="card-surface p-4">
          <label className="text-base font-semibold" htmlFor="sessions">
            How many sessions did you complete?
          </label>
          <div className="mt-3 flex items-center gap-3">
            <button
              type="button"
              aria-label="One fewer session"
              onClick={() => setSessionsCompleted(value => Math.max(0, value - 1))}
              className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/5 text-foreground active:bg-white/10"
            >
              <Minus className="h-5 w-5" aria-hidden="true" />
            </button>
            <input
              id="sessions"
              type="number"
              inputMode="numeric"
              min={0}
              max={30}
              className="field tnum h-14 text-center text-2xl font-semibold"
              value={sessionsCompleted}
              onChange={event => setSessionsCompleted(Math.max(0, Math.min(30, Number(event.target.value) || 0)))}
              aria-describedby="sessions-plan"
            />
            <button
              type="button"
              aria-label="One more session"
              onClick={() => setSessionsCompleted(value => Math.min(30, value + 1))}
              className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/5 text-foreground active:bg-white/10"
            >
              <Plus className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
          <p id="sessions-plan" className="mt-2 text-sm text-soft">
            Your plan: {daysPerWeek} a week
          </p>
        </div>

        <div className="card-surface p-4">
          <p id={sleepLabel} className="text-base font-semibold">
            How well did you sleep?
          </p>
          <div className="mt-3">
            <Scale labelledBy={sleepLabel} value={sleep} onChange={setSleep} lowLabel="Poorly" highLabel="Excellent" />
          </div>
        </div>

        <TextAnswer id="pain" label="Any pain, niggles or injuries?" placeholder="“None” is a fine answer." value={pain} onChange={setPain} />
        <TextAnswer id="help" label="What's one thing you want help with next week?" placeholder="One line is plenty." value={helpRequest} onChange={setHelpRequest} />

        <div className={cn("card-surface p-4", consentMissing && !consent && "border-danger/60")}>
          <label htmlFor="consent" className="flex min-h-11 cursor-pointer items-start gap-3">
            <input
              id="consent"
              type="checkbox"
              checked={consent}
              onChange={event => {
                setConsent(event.target.checked);
                if (event.target.checked) setConsentMissing(false);
              }}
              aria-describedby={consentMissing && !consent ? "consent-error" : undefined}
              className="mt-0.5 h-6 w-6 shrink-0 accent-[var(--brand-lime)]"
            />
            <span className="text-base text-soft-light">{checkInConsentText(coachName)}</span>
          </label>
          {consentMissing && !consent && (
            <p id="consent-error" role="alert" className="mt-2 text-sm font-semibold text-danger">
              Please tick the box to agree before sending.
            </p>
          )}
        </div>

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

        <footer className="space-y-3 pt-4 text-center text-sm text-soft">
          <Link href={`/log/${token}`} className="tap inline-flex items-center font-semibold text-lime">
            Log your weight and lifts instead →
          </Link>
          <p className="flex items-center justify-center gap-2">
            <LogoMark className="h-5 w-5" /> CoachOS AI (Beta) · {coachFirstName} reads a short summary of your answers.
          </p>
          <LegalLinks />
        </footer>
      </form>

      {/* Always-visible send bar, clear of the iPhone home indicator. */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-[#0B1020]/95 backdrop-blur">
        <div className="mx-auto w-full max-w-lg px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          {submit.error && (
            <p role="alert" className="mb-2 rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">
              {submit.error.message}
              <span className="mt-0.5 block text-soft-light">Your answers are saved on this phone. Tap send again in a minute.</span>
            </p>
          )}
          <button
            type="submit"
            form="check-in-form"
            disabled={submit.isPending}
            className="flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-lime px-4 text-base font-semibold text-lime-foreground transition-opacity disabled:opacity-70"
          >
            {submit.isPending ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : <Send className="h-5 w-5" aria-hidden="true" />}
            {submit.isPending ? "Sending to your coach…" : `Send to ${coachFirstName}`}
          </button>
          <p className="mt-1.5 text-center text-xs text-soft">
            {consent ? "Only your coach sees your answers." : "Tick the box above the button to agree, then send."}
          </p>
        </div>
      </div>
    </div>
  );
}
