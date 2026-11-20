import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { DISAPPOINTMENT, WOULD_PAY, type PricingSurveyAnswer } from "@shared/beta";
import { HeartHandshake, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

const SNOOZE_KEY = "coachos.pricingSurveySnoozedUntil";
const SNOOZE_DAYS = 3;

function snoozed(): boolean {
  try {
    return Number(window.localStorage.getItem(SNOOZE_KEY) ?? 0) > Date.now();
  } catch {
    return false;
  }
}

function Choice<T extends string>({ name, options, value, onChange, legend }: { name: string; options: readonly T[]; value: T | null; onChange: (next: T) => void; legend: string }) {
  return (
    <fieldset className="mt-4">
      <legend className="text-sm font-semibold">{legend}</legend>
      <div className="mt-2 flex flex-wrap gap-2" role="radiogroup">
        {options.map(option => (
          <label
            key={option}
            className={cn(
              "tap flex cursor-pointer items-center rounded-xl border px-3.5 py-2 text-sm font-semibold transition-colors",
              value === option ? "border-lime bg-lime text-lime-foreground" : "border-border text-soft-light hover:border-lime/50"
            )}
          >
            <input type="radio" name={name} value={option} checked={value === option} onChange={() => onChange(option)} className="sr-only" />
            {option}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * Asked once, on the dashboard, 14 days after a coach joins: would they miss
 * CoachOS, would they pay for it, and what would make it a clear yes. The
 * answer goes to the founder (Admin -> Beta activity and Feedback).
 */
export function PricingSurveyCard() {
  const utils = trpc.useUtils();
  const status = trpc.survey.status.useQuery(undefined, { staleTime: 5 * 60 * 1000 });
  const [hidden, setHidden] = useState(snoozed);
  const [disappointment, setDisappointment] = useState<PricingSurveyAnswer["disappointment"] | null>(null);
  const [wouldPay, setWouldPay] = useState<PricingSurveyAnswer["wouldPay"] | null>(null);
  const [comment, setComment] = useState("");
  const submit = trpc.survey.submit.useMutation({
    onSuccess: () => {
      toast.success("Thank you! That really helps shape CoachOS.");
      void utils.survey.status.invalidate();
    },
    onError: error => toast.error(error.message),
  });

  if (hidden || !status.data?.show) return null;

  const notNow = () => {
    try {
      window.localStorage.setItem(SNOOZE_KEY, String(Date.now() + SNOOZE_DAYS * 24 * 60 * 60 * 1000));
    } catch {
      // Storage blocked: it just hides for this visit.
    }
    setHidden(true);
  };

  return (
    <section className="card-surface animate-rise border-lime/50 p-4" aria-labelledby="survey-title">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 id="survey-title" className="flex items-center gap-2 text-base font-semibold">
            <HeartHandshake className="h-5 w-5 text-lime" aria-hidden="true" />
            Two quick questions about CoachOS
          </h2>
          <p className="mt-1 text-sm text-soft">You've been using it for a couple of weeks. Honest answers help most, and only the founder sees them.</p>
        </div>
        <button type="button" onClick={notNow} aria-label="Not now" className="tap -my-2 flex items-center justify-center rounded-full text-soft hover:text-foreground">
          <X className="h-4 w-4" />
        </button>
      </div>

      <form
        onSubmit={event => {
          event.preventDefault();
          if (!disappointment || !wouldPay) return;
          submit.mutate({ disappointment, wouldPay, whatWouldMakeItYes: comment.trim() });
        }}
      >
        <Choice name="disappointment" legend="How would you feel if you could no longer use CoachOS?" options={DISAPPOINTMENT} value={disappointment} onChange={setDisappointment} />
        <Choice name="would-pay" legend={`Would you pay ${status.data.price} for it?`} options={WOULD_PAY} value={wouldPay} onChange={setWouldPay} />
        <label className="mt-4 block">
          <span className="text-sm font-semibold">What would make it a clear yes? (optional)</span>
          <textarea rows={2} maxLength={1000} value={comment} onChange={event => setComment(event.target.value)} className="field mt-2 resize-y" placeholder="A feature, a price, anything" />
        </label>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="submit" disabled={!disappointment || !wouldPay || submit.isPending} className="tap rounded-xl bg-lime px-4 py-2 text-sm font-semibold text-lime-foreground disabled:opacity-50">
            {submit.isPending ? "Sending…" : "Send answers"}
          </button>
          <button type="button" onClick={notNow} className="tap rounded-xl px-3 py-2 text-sm font-semibold text-soft hover:text-foreground">
            Not now
          </button>
        </div>
      </form>
    </section>
  );
}
