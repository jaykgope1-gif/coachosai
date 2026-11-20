import { BrandMark } from "@/components/Brand";
import { LegalLinks } from "@/components/LegalLinks";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { CLIENT_COUNTS, COACHING_TYPES, REQUEST_ACCESS_ANCHOR, type ClientCount, type CoachingType } from "@shared/access";
import { BRAND_TAGLINE } from "@shared/brand";
import { ArrowRight, CircleCheck, Inbox, MessageCircle, ShieldCheck, TrendingUp, Wand2 } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "wouter";

const FEATURES: Array<{ icon: LucideIcon; title: string; body: string }> = [
  {
    icon: Wand2,
    title: "Programs in minutes",
    body: "Tell it about the client and AI drafts their training week. You edit, approve and send it on WhatsApp as a clean page they can open any time.",
  },
  {
    icon: Inbox,
    title: "Check-ins that read themselves",
    body: "Clients answer five quick questions on their phone. You get a short summary, and a flag when sleep, energy or an injury needs you.",
  },
  {
    icon: TrendingUp,
    title: "Progress your clients can see",
    body: "Body weight, lifts and personal bests from what clients log, with streaks that keep them showing up.",
  },
  {
    icon: MessageCircle,
    title: "Catch them before they drift",
    body: "Missed sessions and quiet weeks are spotted for you, with a friendly WhatsApp message ready to send.",
  },
];

const STEPS = [
  ["Add your clients", "Name, goal, days a week and any injuries. Two minutes each."],
  ["Send links on WhatsApp", "Their program and weekly check-in open on any phone. No app to install."],
  ["Coach, don't chase", "See who needs you today, reply in a tap, adjust the plan."],
] as const;

function scrollToForm() {
  document.getElementById(REQUEST_ACCESS_ANCHOR)?.scrollIntoView({ behavior: "smooth", block: "start" });
}

function Choice<T extends string>({ legend, name, options, value, onChange }: { legend: string; name: string; options: readonly T[]; value: T | null; onChange: (next: T) => void }) {
  return (
    <fieldset>
      <legend className="text-sm font-semibold">{legend}</legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {options.map(option => (
          <label
            key={option}
            className={cn(
              "tap flex cursor-pointer items-center rounded-xl border px-3.5 py-2 text-sm font-semibold transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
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

function RequestAccessForm() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [coachingType, setCoachingType] = useState<CoachingType | null>(null);
  const [clientCount, setClientCount] = useState<ClientCount | null>(null);
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const request = trpc.access.request.useMutation({ onError: error => setFormError(error.message) });

  if (request.isSuccess) {
    const firstName = name.trim().split(/\s+/)[0];
    return (
      <div className="py-6 text-center" role="status">
        <CircleCheck className="mx-auto h-10 w-10 text-lime" aria-hidden="true" />
        <h3 className="mt-3 text-xl font-semibold">Thanks{firstName ? `, ${firstName}` : ""}. You're on the list.</h3>
        <p className="mx-auto mt-2 max-w-sm text-sm text-soft">
          We're letting coaches in a few at a time. When it's your turn, your invite comes {whatsapp.trim() ? "on WhatsApp or by email" : "by email"}.
        </p>
      </div>
    );
  }

  return (
    <form
      className="space-y-5"
      onSubmit={event => {
        event.preventDefault();
        setFormError(null);
        if (!coachingType || !clientCount) {
          setFormError("Please choose your kind of coaching and how many clients you have.");
          return;
        }
        request.mutate({ name: name.trim(), email: email.trim(), whatsappNumber: whatsapp.trim(), coachingType, clientCount, consent: consent as true, website });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="text-sm font-semibold">Your name</span>
          <input className="field mt-2" value={name} onChange={event => setName(event.target.value)} autoComplete="name" required minLength={2} maxLength={160} />
        </label>
        <label className="block">
          <span className="text-sm font-semibold">Email</span>
          <input className="field mt-2" type="email" value={email} onChange={event => setEmail(event.target.value)} autoComplete="email" inputMode="email" required maxLength={320} />
        </label>
      </div>
      <label className="block">
        <span className="text-sm font-semibold">
          WhatsApp number <span className="font-normal text-soft">(optional, for a quicker invite)</span>
        </span>
        <input className="field mt-2" type="tel" value={whatsapp} onChange={event => setWhatsapp(event.target.value)} autoComplete="tel" inputMode="tel" placeholder="082 123 4567" maxLength={40} />
      </label>
      <Choice legend="What kind of coaching do you do?" name="coaching-type" options={COACHING_TYPES} value={coachingType} onChange={next => { setCoachingType(next); setFormError(null); }} />
      <Choice legend="How many clients do you coach?" name="client-count" options={CLIENT_COUNTS} value={clientCount} onChange={next => { setClientCount(next); setFormError(null); }} />

      {/* For bots only: hidden from people and screen readers. */}
      <div className="absolute -left-[9999px] h-px w-px overflow-hidden" aria-hidden="true">
        <label>
          Website
          <input tabIndex={-1} autoComplete="off" value={website} onChange={event => setWebsite(event.target.value)} />
        </label>
      </div>

      <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm text-soft-light">
        <input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} required className="mt-0.5 h-5 w-5 shrink-0 accent-lime" />
        <span>
          CoachOS may contact me about the beta. I've read the{" "}
          <Link href="/privacy" className="font-semibold text-lime underline-offset-2 hover:underline">
            Privacy notice
          </Link>
          .
        </span>
      </label>

      {formError && (
        <p className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger" role="alert">
          {formError}
        </p>
      )}
      <button type="submit" disabled={request.isPending} className="tap w-full rounded-xl bg-lime px-5 py-3 text-base font-semibold text-lime-foreground transition-opacity hover:opacity-90 disabled:opacity-60 sm:w-auto">
        {request.isPending ? "Sending…" : "Request beta access"}
      </button>
    </form>
  );
}

/**
 * The public front door (what the Instagram link opens): what CoachOS does,
 * and a "Request beta access" form. Logged-in coaches never see it: "/"
 * sends them straight to their dashboard.
 */
export default function Landing() {
  useEffect(() => {
    document.title = `CoachOS · ${BRAND_TAGLINE}`;
    // Arriving from "Request beta access" on the login page.
    if (window.location.hash === `#${REQUEST_ACCESS_ANCHOR}`) window.setTimeout(scrollToForm, 50);
  }, []);

  return (
    <div className="relative min-h-dvh overflow-x-clip bg-background">
      <div className="pointer-events-none absolute -top-48 right-[-10rem] h-[28rem] w-[28rem] rounded-full bg-lime/10 blur-3xl" aria-hidden="true" />

      <header className="relative mx-auto flex w-full max-w-[1120px] items-center justify-between gap-3 px-4 pt-[env(safe-area-inset-top)] sm:px-6">
        <span className="flex min-h-16 items-center">
          <BrandMark />
        </span>
        <Link href="/login" className="tap inline-flex items-center rounded-full border border-border px-4 text-sm font-semibold text-soft-light hover:text-foreground">
          Log in
        </Link>
      </header>

      <main className="relative">
        {/* Hero */}
        <section className="mx-auto grid w-full max-w-[1120px] items-center gap-10 px-4 pt-8 pb-14 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:gap-14 lg:pt-16 lg:pb-24">
          <div className="animate-rise">
            <p className="inline-flex items-center gap-2 rounded-full border border-lime/30 bg-lime-soft px-3 py-1 text-xs font-semibold text-lime">
              Private beta · for fitness coaches in South Africa
            </p>
            <h1 className="mt-5 text-[40px] leading-[1.05] font-semibold tracking-tight sm:text-[56px]">
              Less admin.
              <br />
              <span className="text-lime">Better coaching.</span>
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-soft-light sm:text-lg">
              CoachOS uses AI to draft your clients' programs, read their weekly check-ins and show you who's about to drift, so your evenings go back to coaching, not chasing.
            </p>
            <div className="mt-7 flex flex-col gap-3 sm:flex-row">
              <button type="button" onClick={scrollToForm} className="tap inline-flex items-center justify-center gap-2 rounded-xl bg-lime px-5 py-3 text-base font-semibold text-lime-foreground transition-opacity hover:opacity-90">
                Request beta access <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <Link href="/login" className="tap inline-flex items-center justify-center rounded-xl border border-border px-5 py-3 text-base font-semibold text-soft-light hover:text-foreground">
                I have an account
              </Link>
            </div>
            <p className="mt-4 text-sm text-soft">Free during the beta. No card, no app for your clients to install.</p>
          </div>

          {/* What the coach sees, and (in front) what their client sees. Sample data only. */}
          <div className="relative mx-auto w-full max-w-[440px] pb-6">
            <figure className="w-[70%] max-w-[300px] overflow-hidden rounded-[2rem] border border-white/10 bg-card shadow-2xl shadow-black/50">
              <img src="/landing/coach-dashboard.webp" width={600} height={1240} alt="The coach's dashboard with sample clients: 12 clients, 8 need attention today, each with a button to read their check-in." className="block h-auto w-full" />
            </figure>
            <figure className="absolute right-0 bottom-0 z-10 w-[45%] max-w-[200px] overflow-hidden rounded-[1.5rem] border border-white/15 bg-card shadow-2xl shadow-black/70 ring-8 ring-background">
              <img src="/landing/client-check-in.webp" width={600} height={1240} alt="A client's weekly check-in on their phone: five quick questions and a Send button." className="block h-auto w-full" loading="lazy" />
            </figure>
          </div>
        </section>

        {/* Features */}
        <section className="border-t border-border bg-[#0E1526]/60" aria-labelledby="features-title">
          <div className="mx-auto w-full max-w-[1120px] px-4 py-14 sm:px-6 lg:py-20">
            <div className="pulse-rule mb-4" />
            <h2 id="features-title" className="max-w-xl text-2xl font-semibold sm:text-3xl">
              The admin of coaching, handled.
            </h2>
            <p className="mt-2 max-w-xl text-soft">AI drafts. You decide. Nothing goes to a client until you've seen it.</p>
            <div className="mt-8 grid gap-3 sm:grid-cols-2">
              {FEATURES.map(({ icon: Icon, title, body }) => (
                <article key={title} className="card-surface p-5">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-lime-soft text-lime">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <h3 className="mt-4 text-lg font-semibold">{title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-soft-light">{body}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* How it works */}
        <section className="mx-auto w-full max-w-[1120px] px-4 py-14 sm:px-6 lg:py-20" aria-labelledby="how-title">
          <h2 id="how-title" className="text-2xl font-semibold sm:text-3xl">
            How it works
          </h2>
          <ol className="mt-8 grid gap-6 sm:grid-cols-3">
            {STEPS.map(([title, body], index) => (
              <li key={title} className="flex gap-4 sm:flex-col sm:gap-3">
                <span className="tnum flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-lime/40 text-base font-semibold text-lime">{index + 1}</span>
                <div>
                  <h3 className="text-base font-semibold">{title}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-soft">{body}</p>
                </div>
              </li>
            ))}
          </ol>
          <p className="mt-10 flex max-w-2xl items-start gap-3 rounded-2xl border border-border bg-white/3 p-4 text-sm text-soft-light">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-lime" aria-hidden="true" />
            <span>
              Private by design. Clients agree before they share health details, only you see your clients, and you can delete a client and everything about them at any time.
            </span>
          </p>
        </section>

        {/* Request access */}
        <section id={REQUEST_ACCESS_ANCHOR} className="scroll-mt-4 border-t border-border bg-[#0E1526]/60" aria-labelledby="request-title">
          <div className="mx-auto grid w-full max-w-[1120px] gap-8 px-4 py-14 sm:px-6 lg:grid-cols-[0.8fr_1.2fr] lg:gap-14 lg:py-20">
            <div>
              <div className="pulse-rule mb-4" />
              <h2 id="request-title" className="text-2xl font-semibold sm:text-3xl">
                Request beta access
              </h2>
              <p className="mt-3 text-soft-light">
                We're letting in a small group of coaches and building CoachOS around how they work. Tell us a little about you and we'll send your invite.
              </p>
              <ul className="mt-5 space-y-2 text-sm text-soft-light">
                {["Free while the beta runs", "Sample clients to try it straight away", "A direct line to the founder for feedback"].map(item => (
                  <li key={item} className="flex items-center gap-2">
                    <CircleCheck className="h-4 w-4 shrink-0 text-lime" aria-hidden="true" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
            <div className="card-surface p-5 sm:p-6">
              <RequestAccessForm />
            </div>
          </div>
        </section>
      </main>

      <footer className="mx-auto w-full max-w-[1120px] px-4 py-8 pb-[max(2rem,env(safe-area-inset-bottom))] sm:px-6">
        <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
          <BrandMark compact />
          <LegalLinks />
        </div>
      </footer>
    </div>
  );
}
