import { useCoach } from "@/hooks/useCoach";
import { trpc } from "@/lib/trpc";
import { AlertTriangle, Loader2, UserRound } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useLocation } from "wouter";

/** The logged-in coach's account settings, including permanent account deletion. */
export default function Account() {
  const { coach } = useCoach();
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
      </section>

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
            className="mt-4 rounded-xl border border-danger/50 px-4 py-2 text-sm font-semibold text-danger hover:bg-danger/10"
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
                className="flex items-center gap-2 rounded-xl bg-danger px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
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
