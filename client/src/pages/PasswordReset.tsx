import { BrandMark } from "@/components/AppShell";
import { LegalLinks } from "@/components/LegalLinks";
import { trpc } from "@/lib/trpc";
import { MIN_PASSWORD_LENGTH, SUPPORT_EMAIL } from "@shared/const";
import { CheckCircle2, Loader2, Mail } from "lucide-react";
import { useState } from "react";
import { Link } from "wouter";

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5 py-10">
      <BrandMark />
      <div className="card-surface animate-rise mt-6 p-6 sm:p-8">
        <h1 className="text-xl font-semibold">{title}</h1>
        {children}
      </div>
      <LegalLinks className="mt-4" />
    </div>
  );
}

/** /forgot-password: asks for the email and always gives the same answer. */
export function ForgotPasswordPage() {
  const available = trpc.auth.emailResetAvailable.useQuery();
  const [email, setEmail] = useState("");
  const request = trpc.auth.requestPasswordReset.useMutation();

  if (available.data && !available.data.available) {
    return (
      <Shell title="Reset your password">
        <p className="mt-2 text-sm text-soft">
          Email <a href={`mailto:${SUPPORT_EMAIL}`} className="font-semibold text-lime">{SUPPORT_EMAIL}</a> from your account address
          and we'll set a temporary password for you.
        </p>
        <Link href="/login" className="mt-5 inline-block text-sm font-semibold text-lime">
          ← Back to log in
        </Link>
      </Shell>
    );
  }

  if (request.isSuccess) {
    return (
      <Shell title="Check your email">
        <p className="mt-2 flex gap-2 text-sm text-soft">
          <Mail className="mt-0.5 h-4 w-4 shrink-0 text-lime" />
          If {email.trim()} has a CoachOS account, a link to choose a new password is on its way. It works once and expires in 30
          minutes. Check your spam folder if it doesn't arrive in a few minutes.
        </p>
        <Link href="/login" className="mt-5 inline-block text-sm font-semibold text-lime">
          ← Back to log in
        </Link>
      </Shell>
    );
  }

  return (
    <Shell title="Reset your password">
      <p className="mt-2 text-sm text-soft">Enter the email you log in with and we'll send you a link to choose a new password.</p>
      <form
        className="mt-5 space-y-4"
        onSubmit={event => {
          event.preventDefault();
          request.mutate({ email: email.trim() });
        }}
      >
        <label className="block">
          <span className="label-caps">Email</span>
          <input
            type="email"
            autoComplete="email"
            required
            className="field mt-1.5"
            value={email}
            onChange={event => setEmail(event.target.value)}
            placeholder="you@yourcoaching.com"
          />
        </label>
        {request.error && (
          <p className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger" role="alert">
            {request.error.message}
          </p>
        )}
        <button
          type="submit"
          disabled={request.isPending}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-lime px-4 py-3 text-sm font-semibold text-lime-foreground disabled:opacity-60"
        >
          {request.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
          Send reset link
        </button>
      </form>
      <Link href="/login" className="mt-5 inline-block text-sm font-semibold text-soft hover:text-foreground">
        ← Back to log in
      </Link>
    </Shell>
  );
}

/** /reset-password/:token: choose a new password with the emailed link. */
export function ResetPasswordPage({ token }: { token: string }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [mismatch, setMismatch] = useState(false);
  const reset = trpc.auth.resetPassword.useMutation();

  if (reset.isSuccess) {
    return (
      <Shell title="Password changed">
        <p className="mt-2 flex gap-2 text-sm text-soft">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-lime" />
          Your new password is set and every device was logged out. Log in with your new password.
        </p>
        <Link href="/login" className="mt-5 inline-block rounded-xl bg-lime px-4 py-2.5 text-sm font-semibold text-lime-foreground">
          Log in
        </Link>
      </Shell>
    );
  }

  return (
    <Shell title="Choose a new password">
      <form
        className="mt-5 space-y-4"
        onSubmit={event => {
          event.preventDefault();
          setMismatch(password !== confirm);
          if (password === confirm) reset.mutate({ token, password });
        }}
      >
        <label className="block">
          <span className="label-caps">New password</span>
          <input type="password" autoComplete="new-password" required minLength={MIN_PASSWORD_LENGTH} className="field mt-1.5" value={password} onChange={event => setPassword(event.target.value)} />
          <span className="mt-1 block text-xs text-soft">At least {MIN_PASSWORD_LENGTH} characters.</span>
        </label>
        <label className="block">
          <span className="label-caps">New password again</span>
          <input type="password" autoComplete="new-password" required className="field mt-1.5" value={confirm} onChange={event => setConfirm(event.target.value)} />
        </label>
        {(mismatch || reset.error) && (
          <p className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger" role="alert">
            {mismatch ? "The two passwords don't match." : reset.error?.message}
            {reset.error?.message.includes("expired") && (
              <Link href="/forgot-password" className="mt-1 block font-semibold text-lime">
                Send a new link
              </Link>
            )}
          </p>
        )}
        <button
          type="submit"
          disabled={reset.isPending}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-lime px-4 py-3 text-sm font-semibold text-lime-foreground disabled:opacity-60"
        >
          {reset.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
          Set new password
        </button>
      </form>
    </Shell>
  );
}
