import { BrandMark } from "@/components/AppShell";
import { useCoach } from "@/hooks/useCoach";
import { trpc } from "@/lib/trpc";
import { LegalLinks } from "@/components/LegalLinks";
import { BETA_DATA_NOTICE, MIN_PASSWORD_LENGTH, SUPPORT_EMAIL } from "@shared/const";
import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";

type Mode = "login" | "signup";

export default function Login() {
  const { coach, loading, refresh } = useCoach();
  const [, navigate] = useLocation();
  const [mode, setMode] = useState<Mode>("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  // "Forgot password?" by email only when the server can send email; otherwise the founder resets it.
  const emailReset = trpc.auth.emailResetAvailable.useQuery(undefined, { retry: false });

  useEffect(() => {
    if (!loading && coach) navigate("/this-week", { replace: true });
  }, [coach, loading, navigate]);

  const afterAuth = async () => {
    await refresh();
    navigate("/this-week", { replace: true });
  };

  const login = trpc.auth.login.useMutation({
    onSuccess: afterAuth,
    onError: error => setFormError(error.message),
  });
  const signup = trpc.auth.signup.useMutation({
    onSuccess: afterAuth,
    onError: error => setFormError(error.message),
  });
  const busy = login.isPending || signup.isPending;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);
    if (mode === "signup" && name.trim().length < 2) {
      setFormError("Please enter your name.");
      return;
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      setFormError(`Password needs at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }
    if (mode === "login") {
      login.mutate({ email: email.trim(), password });
    } else {
      signup.mutate({
        name: name.trim(),
        email: email.trim(),
        password,
        inviteCode: inviteCode.trim(),
      });
    }
  };

  return (
    <div className="relative min-h-dvh overflow-hidden bg-background">
      <div className="pointer-events-none absolute -top-40 -right-24 h-96 w-96 rounded-full bg-lime/8 blur-3xl" />
      <div className="mx-auto flex min-h-dvh w-full max-w-[1080px] flex-col justify-center gap-10 px-5 py-12 lg:flex-row lg:items-center lg:gap-16 lg:px-8">
        <section className="lg:w-[46%]">
          <BrandMark />
          <h1 className="mt-7 text-3xl leading-tight font-semibold sm:text-4xl">
            Nine clients.
            <br />
            <span className="text-lime">Two need you today.</span>
          </h1>
          <p className="mt-4 max-w-md text-[15px] leading-relaxed text-soft">
            CoachOS AI drafts your weekly programs, reads every check-in for you and shows
            you who is about to drift — before they quit. AI drafts. You decide.
          </p>
          <ul className="mt-8 space-y-3 text-sm">
            {[
              "Generate an editable program in seconds, not an evening",
              "Every check-in summarised into two lines and a flag",
              "At-risk clients surfaced the moment they go quiet",
            ].map(line => (
              <li key={line} className="flex items-start gap-3">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-lime" />
                <span className="text-soft">{line}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="w-full lg:w-[54%]">
          <div className="card-surface animate-rise p-6 sm:p-8">
            <div className="flex rounded-full border border-border bg-white/4 p-1">
              {(
                [
                  { key: "login", label: "Log in" },
                  { key: "signup", label: "Sign up" },
                ] as const
              ).map(tab => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    setMode(tab.key);
                    setFormError(null);
                  }}
                  className={
                    "flex-1 rounded-full px-4 py-2 text-sm font-semibold transition-colors " +
                    (mode === tab.key
                      ? "bg-lime text-lime-foreground"
                      : "text-soft hover:text-foreground")
                  }
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
              {mode === "signup" && (
                <div>
                  <label className="label-caps" htmlFor="coach-name">
                    Your name
                  </label>
                  <input
                    id="coach-name"
                    className="field mt-1.5"
                    value={name}
                    onChange={event => setName(event.target.value)}
                    placeholder="Alex Morgan"
                    autoComplete="name"
                  />
                </div>
              )}
              {mode === "signup" && (
                <div>
                  <label className="label-caps" htmlFor="invite-code">
                    Beta invite code
                  </label>
                  <input
                    id="invite-code"
                    className="field mt-1.5"
                    value={inviteCode}
                    onChange={event => setInviteCode(event.target.value)}
                    placeholder="Provided by Jay"
                    autoComplete="off"
                    required
                  />
                </div>
              )}
              {mode === "signup" && (
                <p className="rounded-xl border border-lime/25 bg-lime-soft px-3 py-2 text-xs leading-relaxed text-soft">
                  {BETA_DATA_NOTICE}
                </p>
              )}
              <div>
                <label className="label-caps" htmlFor="coach-email">
                  Email
                </label>
                <input
                  id="coach-email"
                  type="email"
                  className="field mt-1.5"
                  value={email}
                  onChange={event => setEmail(event.target.value)}
                  placeholder="you@yourcoaching.com"
                  autoComplete="email"
                  required
                />
              </div>
              <div>
                <label className="label-caps" htmlFor="coach-password">
                  Password
                </label>
                <input
                  id="coach-password"
                  type="password"
                  className="field mt-1.5"
                  value={password}
                  onChange={event => setPassword(event.target.value)}
                  placeholder={
                    mode === "signup" ? `At least ${MIN_PASSWORD_LENGTH} characters` : "••••••••"
                  }
                  autoComplete={mode === "signup" ? "new-password" : "current-password"}
                  required
                />
              </div>

              {formError && (
                <p className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">
                  {formError}
                </p>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-xl bg-lime px-4 py-3 text-sm font-semibold text-lime-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
              >
                {busy
                  ? "One moment…"
                  : mode === "login"
                    ? "Log in"
                    : "Create my account"}
              </button>
            </form>

            <p className="mt-5 text-center text-xs text-soft">
              Private beta access is invite-only. Email <a href={`mailto:${SUPPORT_EMAIL}`} className="font-semibold text-lime">{SUPPORT_EMAIL}</a> for a single-use code.
            </p>
            <p className="mt-2 text-center text-xs text-soft">
              {emailReset.data?.available ? (
                <Link href="/forgot-password" className="tap font-semibold text-lime">
                  Forgot password?
                </Link>
              ) : (
                <>
                  Forgot your password? <Link href="/support" className="tap font-semibold text-lime">Get help</Link>
                </>
              )}
            </p>
            <LegalLinks className="mt-4" />
          </div>
        </section>
      </div>
    </div>
  );
}
