import { BrandMark } from "@/components/AppShell";
import { LegalLinks } from "@/components/LegalLinks";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { BETA_SIGNUP_CONSENT_TEXT, SUPPORT_EMAIL } from "@shared/const";
import { CheckCircle2, Eye, Loader2, ShieldCheck, UserCheck } from "lucide-react";
import { useState } from "react";
import { Link } from "wouter";

const BENEFITS = [
  {
    icon: UserCheck,
    title: "Catch clients before they quit",
    text: "Missed check-ins, skipped sessions and pain reports surface as a short list every Monday, not three weeks later.",
  },
  {
    icon: Eye,
    title: "Every flag shows the reason",
    text: "Each client in the list comes with the answer or log behind it, so you can check it in seconds.",
  },
  {
    icon: ShieldCheck,
    title: "You stay in charge. AI only drafts",
    text: "Programs and messages are drafts you edit and send yourself. Nothing reaches a client without you.",
  },
];

/** Fictional clients for the picture of the This week screen (clearly labelled). */
const MOCK = [
  {
    initials: "TE",
    name: "Tom E.",
    tier: "urgent" as const,
    reasons: [
      ["Reported pain or a niggle", "“Lower back is tight after heavy pulls” (check-in 6 days ago)"],
      ["Missed sessions", "3 of 5 planned sessions"],
    ],
    step: "Ask how it feels and adjust this week's sessions around it",
  },
  {
    initials: "JB",
    name: "Josh B.",
    tier: "urgent" as const,
    reasons: [["Gone quiet", "Last check-in 14 days ago"]],
    step: "Reach out personally with a short, no-pressure message",
  },
  {
    initials: "PS",
    name: "Priya S.",
    tier: "this_week" as const,
    reasons: [["Missed program days", "Logged 1 of 3 program days last week; missed Day 2, Day 3"]],
    step: "Ask what got in the way and agree a realistic week",
  },
];

function ThisWeekMock() {
  return (
    <figure className="card-surface overflow-hidden" aria-label="Example of the This week screen, using fictional sample clients">
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <span className="label-caps">This week · Mon 16 Nov</span>
        <span className="rounded-full border border-border px-2 py-0.5 text-[10px] font-semibold text-soft">Sample data</span>
      </div>
      <div className="space-y-3 p-4" aria-hidden="true">
        <p className="text-lg font-semibold">
          <span className="text-danger">4</span> clients need you this week.
        </p>
        <div className="h-1.5 overflow-hidden rounded-full bg-white/8">
          <div className="h-full w-1/4 rounded-full bg-lime" />
        </div>
        {MOCK.map(client => (
          <div key={client.name} className={cn("rounded-xl border border-border border-l-4 bg-white/3 p-3", client.tier === "urgent" ? "border-l-danger" : "border-l-warn")}>
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-secondary text-[10px] font-semibold">{client.initials}</span>
              <span className="text-sm font-semibold">{client.name}</span>
            </div>
            <ul className="mt-2 space-y-1">
              {client.reasons.map(([title, evidence]) => (
                <li key={title} className="text-xs">
                  <span className="font-medium">{title}</span>
                  <span className="text-soft"> · {evidence}</span>
                </li>
              ))}
            </ul>
            <div className="mt-2 rounded-lg border border-lime/25 bg-lime-soft px-2.5 py-1.5 text-xs">
              <span className="font-semibold text-lime">Next step: </span>
              {client.step}
            </div>
          </div>
        ))}
      </div>
      <figcaption className="border-t border-border px-4 py-2.5 text-[11px] text-soft">
        Fictional sample clients. Every reason shows the data behind it.
      </figcaption>
    </figure>
  );
}

function JoinForm() {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState("");
  const join = trpc.betaSignup.join.useMutation();

  if (join.isSuccess) {
    return (
      <div className="card-surface p-5 text-center" role="status">
        <CheckCircle2 className="mx-auto h-7 w-7 text-lime" />
        <p className="mt-3 font-semibold">Thanks, you're on the list.</p>
        <p className="mt-1 text-sm text-soft">We'll email you when there's a beta place. Questions: {SUPPORT_EMAIL}</p>
      </div>
    );
  }

  return (
    <form
      id="join"
      className="card-surface space-y-3 p-5"
      onSubmit={event => {
        event.preventDefault();
        if (consent) join.mutate({ email: email.trim(), name: name.trim() || undefined, consent: true, website });
      }}
    >
      <h2 className="text-lg font-semibold">Join the beta</h2>
      <p className="text-sm text-soft">For coaches whose clients check in weekly. Invite-only while we keep the beta small.</p>
      <label className="block">
        <span className="label-caps">Email</span>
        <input type="email" required autoComplete="email" className="field mt-1.5" value={email} onChange={event => setEmail(event.target.value)} placeholder="you@yourcoaching.com" />
      </label>
      <label className="block">
        <span className="label-caps">First name (optional)</span>
        <input autoComplete="given-name" maxLength={160} className="field mt-1.5" value={name} onChange={event => setName(event.target.value)} />
      </label>
      <label className="flex min-h-11 items-start gap-3 text-sm text-soft">
        <input type="checkbox" required checked={consent} onChange={event => setConsent(event.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--brand-lime)]" />
        <span>
          {BETA_SIGNUP_CONSENT_TEXT}{" "}
          <Link href="/privacy" className="font-semibold text-lime">
            Privacy
          </Link>
        </span>
      </label>
      <label className="sr-only" htmlFor="join-website">
        Leave this field blank
      </label>
      <input id="join-website" tabIndex={-1} autoComplete="off" value={website} onChange={event => setWebsite(event.target.value)} className="absolute -left-[9999px] h-px w-px opacity-0" aria-hidden="true" />
      {join.error && (
        <p className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger" role="alert">
          {join.error.message}
        </p>
      )}
      <button type="submit" disabled={join.isPending} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-lime px-4 text-sm font-semibold text-lime-foreground disabled:opacity-60">
        {join.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
        Join the beta
      </button>
    </form>
  );
}

/** "/" for visitors who aren't logged in. Logged-in coaches go straight to This week. */
export default function Landing() {
  return (
    <div className="relative min-h-dvh overflow-hidden bg-background">
      <div className="pointer-events-none absolute -top-40 -right-24 h-96 w-96 rounded-full bg-lime/8 blur-3xl" />
      <header className="relative mx-auto flex w-full max-w-[1080px] items-center justify-between px-5 py-5 lg:px-8">
        <BrandMark />
        <Link href="/login" className="flex min-h-11 items-center rounded-xl border border-border px-4 text-sm font-semibold text-soft hover:text-foreground">
          Log in
        </Link>
      </header>

      <main className="relative mx-auto w-full max-w-[1080px] px-5 pb-12 lg:px-8">
        <section className="grid items-start gap-10 pt-6 lg:grid-cols-[1.05fr_0.95fr] lg:gap-14 lg:pt-14">
          <div>
            <div className="pulse-rule mb-5" />
            <h1 className="text-[34px] leading-[1.1] font-semibold sm:text-5xl">Know which clients need you this week.</h1>
            <p className="mt-5 max-w-lg text-[17px] leading-relaxed text-soft">
              Every Monday, CoachOS AI shows you which clients need you, why, and what to do next, so your weekly review takes
              minutes, not an evening.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <a href="#join" className="flex min-h-12 items-center rounded-xl bg-lime px-5 text-sm font-semibold text-lime-foreground">
                Join the beta
              </a>
              <Link href="/login" className="flex min-h-12 items-center px-2 text-sm font-semibold text-soft hover:text-foreground">
                Already a coach here? Log in →
              </Link>
            </div>
            <ul className="mt-10 space-y-5">
              {BENEFITS.map(benefit => (
                <li key={benefit.title} className="flex gap-4">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-lime-soft text-lime">
                    <benefit.icon className="h-5 w-5" />
                  </span>
                  <span>
                    <span className="block font-semibold">{benefit.title}</span>
                    <span className="mt-0.5 block text-sm leading-relaxed text-soft">{benefit.text}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <ThisWeekMock />
        </section>

        <section className="mx-auto mt-14 max-w-md">
          <JoinForm />
        </section>
      </main>

      <footer className="relative border-t border-border px-5 py-6 text-center">
        <p className="text-xs text-soft">CoachOS AI (Beta) · for fitness coaches · AI drafts, you decide.</p>
        <LegalLinks className="mt-3" />
      </footer>
    </div>
  );
}
