import { useCoach } from "@/hooks/useCoach";
import { trpc } from "@/lib/trpc";
import { MIN_PASSWORD_LENGTH } from "@shared/const";
import { ADMIN_NAV, openFeedback } from "@/components/AppShell";
import { AlertTriangle, KeyRound, Loader2, LogOut, MessageSquare, MonitorSmartphone, UserRound } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Link, useLocation } from "wouter";

function ChangePassword() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const change = trpc.account.changePassword.useMutation({
    onSuccess: () => {
      toast.success("Password changed. Your other devices have been signed out.");
      setCurrent("");
      setNext("");
      setRepeat("");
    },
    onError: error => toast.error(error.message),
  });
  const mismatch = repeat.length > 0 && next !== repeat;

  return (
    <section className="card-surface animate-rise p-5">
      <div className="flex items-center gap-2">
        <KeyRound className="h-4 w-4 text-soft" />
        <h2 className="text-sm font-semibold">Change password</h2>
      </div>
      <p className="mt-1.5 text-xs text-soft">
        Use this after a founder reset too. Changing your password signs out your other devices.
      </p>
      <form
        className="mt-3 grid gap-3 sm:grid-cols-3"
        onSubmit={event => {
          event.preventDefault();
          if (!mismatch) change.mutate({ currentPassword: current, newPassword: next });
        }}
      >
        <label>
          <span className="label-caps">Current password</span>
          <input type="password" autoComplete="current-password" className="field mt-1.5" value={current} onChange={event => setCurrent(event.target.value)} required />
        </label>
        <label>
          <span className="label-caps">New password</span>
          <input type="password" autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} className="field mt-1.5" placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`} value={next} onChange={event => setNext(event.target.value)} required />
        </label>
        <label>
          <span className="label-caps">New password again</span>
          <input type="password" autoComplete="new-password" className="field mt-1.5" value={repeat} onChange={event => setRepeat(event.target.value)} required />
        </label>
        {mismatch && <p className="text-xs text-danger sm:col-span-3">The new passwords don't match.</p>}
        <div className="sm:col-span-3">
          <button type="submit" disabled={change.isPending || mismatch || !current || !next} className="tap rounded-xl bg-lime px-4 py-2 text-sm font-semibold text-lime-foreground disabled:opacity-50">
            {change.isPending ? "Saving…" : "Change password"}
          </button>
        </div>
      </form>
    </section>
  );
}

function LogoutEverywhere() {
  const utils = trpc.useUtils();
  const [, navigate] = useLocation();
  const logout = trpc.account.logoutEverywhere.useMutation({
    onSuccess: async () => {
      toast.success("Signed out on every device.");
      await utils.invalidate();
      navigate("/login", { replace: true });
    },
    onError: error => toast.error(error.message),
  });
  return (
    <section className="card-surface animate-rise p-5">
      <div className="flex items-center gap-2">
        <MonitorSmartphone className="h-4 w-4 text-soft" />
        <h2 className="text-sm font-semibold">Log out of all devices</h2>
      </div>
      <p className="mt-1.5 text-xs text-soft">
        Signs you out everywhere at once, including this browser, for example if you lost a phone or used a shared computer.
      </p>
      <button
        type="button"
        disabled={logout.isPending}
        onClick={() => window.confirm("Sign out on every device, including this one?") && logout.mutate()}
        className="tap mt-3 rounded-xl border border-border px-4 py-2 text-sm font-semibold text-soft hover:text-foreground disabled:opacity-50"
      >
        {logout.isPending ? "Signing out…" : "Log out of all devices"}
      </button>
    </section>
  );
}

/** The logged-in coach's account settings, including permanent account deletion. */
export default function Account() {
  const { coach, logout } = useCoach();
  const utils = trpc.useUtils();
  const [, navigate] = useLocation();
  const [confirming, setConfirming] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmText, setConfirmText] = useState("");

  const deleteAccount = trpc.account.delete.useMutation({
    onSuccess: async result => {
      toast.success(`Your account and ${result.clients} client${result.clients === 1 ? "" : "s"} were permanently deleted.`);
      await utils.invalidate();
      navigate("/login", { replace: true });
    },
    onError: error => toast.error(error.message),
  });

  return (
    <div className="space-y-5">
      <header className="animate-rise">
        <div className="pulse-rule mb-4" />
        <h1 className="text-2xl font-semibold sm:text-[28px]">Account settings</h1>
      </header>

      <section className="card-surface animate-rise p-5">
        <div className="flex items-center gap-2">
          <UserRound className="h-4 w-4 text-soft" />
          <h2 className="text-sm font-semibold">Your account</h2>
        </div>
        <dl className="mt-3 grid gap-3 sm:grid-cols-2">
          <div>
            <dt className="label-caps">Name</dt>
            <dd className="mt-1 text-sm">{coach?.name}</dd>
          </div>
          <div>
            <dt className="label-caps">Email</dt>
            <dd className="mt-1 text-sm">{coach?.email}</dd>
          </div>
        </dl>
        <div className="mt-4 flex flex-wrap gap-2 border-t border-border pt-4">
          <button type="button" onClick={logout} className="tap flex items-center gap-2 rounded-xl border border-border px-4 py-2 text-sm font-semibold text-soft transition-colors hover:text-foreground">
            <LogOut className="h-4 w-4" /> Log out
          </button>
          <button type="button" onClick={openFeedback} className="tap flex items-center gap-2 rounded-xl border border-lime/40 bg-lime-soft px-4 py-2 text-sm font-semibold text-lime">
            <MessageSquare className="h-4 w-4" /> Send feedback
          </button>
        </div>
      </section>

      {coach?.isAdmin && (
        <section className="card-surface animate-rise p-5 lg:hidden">
          <h2 className="text-sm font-semibold">Admin</h2>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {ADMIN_NAV.map(item => {
              const Icon = item.icon;
              return (
                <Link key={item.href} href={item.href} className="tap flex items-center gap-2 rounded-xl border border-border px-3 py-2 text-sm font-semibold text-soft hover:text-foreground">
                  <Icon className="h-4 w-4" /> {item.label}
                </Link>
              );
            })}
          </div>
        </section>
      )}

      <ChangePassword />
      <LogoutEverywhere />

      <section className="card-surface animate-rise border-danger/40 p-5">
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-danger" />
          <h2 className="text-sm font-semibold text-danger">Delete my coach account</h2>
        </div>
        <p className="mt-2 text-sm text-soft">
          This permanently deletes your account and <strong className="text-foreground">everything in it</strong>: every client, their
          check-ins, programs, notes, training logs and progress photos, and any feedback you sent. It can't be undone, and your
          clients' links stop working at once.
        </p>
        {coach?.isAdmin && (
          <p className="mt-2 rounded-xl border border-warn/40 bg-warn/10 px-3 py-2 text-xs text-warn">
            You are the admin. After deleting this account nobody can manage invites until another account is made admin.
          </p>
        )}

        {!confirming ? (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="tap mt-4 rounded-xl border border-danger/50 px-4 py-2 text-sm font-semibold text-danger hover:bg-danger/10"
          >
            Delete my account…
          </button>
        ) : (
          <form
            className="mt-4 space-y-3"
            onSubmit={event => {
              event.preventDefault();
              deleteAccount.mutate({ password, confirmText });
            }}
          >
            <label className="block">
              <span className="label-caps">Your password</span>
              <input type="password" autoComplete="current-password" className="field mt-1.5" value={password} onChange={event => setPassword(event.target.value)} required />
            </label>
            <label className="block">
              <span className="label-caps">Type DELETE to confirm</span>
              <input className="field mt-1.5" autoComplete="off" value={confirmText} onChange={event => setConfirmText(event.target.value)} required />
            </label>
            <div className="flex gap-2">
              <button type="button" onClick={() => { setConfirming(false); setPassword(""); setConfirmText(""); }} className="rounded-xl border border-border px-4 py-2 text-sm font-semibold text-soft">
                Cancel
              </button>
              <button
                type="submit"
                disabled={deleteAccount.isPending || confirmText !== "DELETE" || !password}
                className="tap flex items-center gap-2 rounded-xl bg-danger px-4 py-2 text-sm font-semibold text-lime-foreground disabled:opacity-50"
              >
                {deleteAccount.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                Permanently delete everything
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
