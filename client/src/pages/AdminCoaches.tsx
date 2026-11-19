import { ListSkeleton } from "@/components/Skeletons";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { relativeDays, shortDate } from "@/lib/format";
import { trpc } from "@/lib/trpc";
import { Copy, KeyRound, UsersRound } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

/**
 * Founder-only: coach accounts and password resets. A reset shows a temporary
 * password once; only its hash is stored and it is never logged.
 */
export default function AdminCoaches() {
  const coaches = trpc.admin.coaches.list.useQuery();
  const [issued, setIssued] = useState<{ name: string; email: string; password: string } | null>(null);
  const [deleting, setDeleting] = useState<DeletingCoach | null>(null);
  const reset = trpc.admin.coaches.resetPassword.useMutation({
    onError: error => toast.error(error.message),
  });

  const resetFor = (coach: { id: number; name: string; email: string }) => {
    if (!window.confirm(`Reset ${coach.name}'s password? They'll be signed out everywhere and need the temporary password to log in.`)) return;
    reset.mutate(
      { coachId: coach.id },
      { onSuccess: result => setIssued({ name: coach.name, email: result.email, password: result.temporaryPassword }) }
    );
  };

  const copy = async () => {
    if (!issued) return;
    try {
      await navigator.clipboard.writeText(issued.password);
      toast.success("Temporary password copied.");
    } catch {
      toast.error("Couldn't copy automatically. Select the password and copy it.");
    }
  };

  return (
    <div className="space-y-5">
      <header className="animate-rise">
        <div className="pulse-rule mb-4" />
        <h1 className="text-2xl font-semibold sm:text-[28px]">Coaches</h1>
        <p className="mt-2 text-sm text-soft">Founder only. Reset a coach's password when they're locked out (no email is sent), or delete test accounts.</p>
      </header>

      {issued && (
        <section className="card-surface animate-rise border-lime/40 p-5">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-lime" />
            <h2 className="text-sm font-semibold">Temporary password for {issued.name}</h2>
          </div>
          <p className="mt-1.5 text-xs text-soft">
            Shown once. Give it to {issued.email} privately (not in a group chat), and ask them to change it under Account settings
            after logging in.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <code className="tnum rounded-xl border border-border bg-white/4 px-3 py-2 text-base font-semibold tracking-wider select-all">{issued.password}</code>
            <button type="button" onClick={copy} className="flex items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-xs font-semibold text-soft hover:text-foreground">
              <Copy className="h-3.5 w-3.5" /> Copy
            </button>
            <button type="button" onClick={() => setIssued(null)} className="rounded-xl border border-border px-3 py-2 text-xs font-semibold text-soft hover:text-foreground">
              Done, hide it
            </button>
          </div>
        </section>
      )}

      <section className="card-surface animate-rise overflow-hidden">
        <div className="flex items-center gap-2 px-4 pt-4 pb-3">
          <UsersRound className="h-4 w-4 text-soft" />
          <h2 className="text-sm font-semibold">Coach accounts</h2>
        </div>
        {coaches.isLoading ? (
          <ListSkeleton rows={3} />
        ) : coaches.error ? (
          <div className="border-t border-border px-4 py-5">
            <p className="text-sm text-soft">{coaches.error.message}</p>
            <button type="button" onClick={() => coaches.refetch()} className="mt-3 rounded-xl bg-lime px-4 py-2 text-sm font-semibold text-lime-foreground">
              Try again
            </button>
          </div>
        ) : (
          <ul className="border-t border-border">
            {(coaches.data ?? []).map(coach => (
              <li key={coach.id} className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3 last:border-b-0">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">
                    {coach.name} {coach.isAdmin && <span className="ml-1 text-xs font-semibold text-lime">admin</span>}
                  </div>
                  <div className="truncate text-xs text-soft">{coach.email}</div>
                  <div className="text-xs text-soft">
                    {coach.clientCount} {coach.clientCount === 1 ? "client" : "clients"} · joined {shortDate(new Date(coach.createdAt).toISOString())} · last signed in{" "}
                    {relativeDays(new Date(coach.lastSignedIn).toISOString()).toLowerCase()}
                  </div>
                </div>
                {!coach.isAdmin && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={reset.isPending}
                      onClick={() => resetFor(coach)}
                      className="tap rounded-xl border border-border px-3 py-1.5 text-sm font-semibold text-soft hover:text-foreground disabled:opacity-50"
                    >
                      Reset password
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleting({ id: coach.id, name: coach.name, email: coach.email, clientCount: coach.clientCount })}
                      className="tap rounded-xl border border-danger/50 px-3 py-1.5 text-sm font-semibold text-danger hover:bg-danger/10"
                    >
                      Delete account…
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {deleting && <DeleteCoachDialog coach={deleting} onClose={() => setDeleting(null)} />}

      <ConnectionCheck />
    </div>
  );
}

type DeletingCoach = { id: number; name: string; email: string; clientCount: number };

/** Permanently deletes another coach's account and all their data, confirmed by typing their email. */
function DeleteCoachDialog({ coach, onClose }: { coach: DeletingCoach; onClose: () => void }) {
  const utils = trpc.useUtils();
  const [typed, setTyped] = useState("");
  const remove = trpc.admin.coaches.delete.useMutation({
    onSuccess: async result => {
      toast.success(`${coach.name}'s account and ${result.clients} ${result.clients === 1 ? "client" : "clients"} were permanently deleted.`);
      await utils.admin.coaches.list.invalidate();
      onClose();
    },
    onError: error => toast.error(error.message),
  });
  const matches = typed.trim().toLowerCase() === coach.email.toLowerCase();
  return (
    <AlertDialog open onOpenChange={open => !open && !remove.isPending && onClose()}>
      <AlertDialogContent className="border-border bg-card text-foreground">
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {coach.name}'s account?</AlertDialogTitle>
          <AlertDialogDescription className="text-soft">
            This permanently deletes the coach account {coach.email} and everything in it: {coach.clientCount}{" "}
            {coach.clientCount === 1 ? "client" : "clients"} with their check-ins, programs, notes, training logs and photos. Their
            clients' links stop working at once. It can't be undone (backups keep a copy for up to 7 days).
          </AlertDialogDescription>
        </AlertDialogHeader>
        <label className="block">
          <span className="text-sm text-soft">
            Type <strong className="font-semibold text-foreground select-all">{coach.email}</strong> to confirm
          </span>
          <input className="field mt-1.5" autoComplete="off" spellCheck={false} value={typed} onChange={event => setTyped(event.target.value)} />
        </label>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={remove.isPending} className="tap border-border bg-transparent text-foreground hover:bg-white/5">
            Cancel
          </AlertDialogCancel>
          <AlertDialogAction
            disabled={!matches || remove.isPending}
            onClick={event => {
              event.preventDefault();
              remove.mutate({ coachId: coach.id, confirmEmail: typed });
            }}
            className="tap bg-danger text-lime-foreground hover:bg-danger/90 disabled:opacity-50"
          >
            {remove.isPending ? "Deleting…" : "Permanently delete"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** After deploying: confirms TRUST_PROXY is right by showing the address the app sees. */
function ConnectionCheck() {
  const check = trpc.admin.connectionCheck.useQuery();
  return (
    <section className="card-surface animate-rise p-5">
      <h2 className="text-sm font-semibold">Connection check (for TRUST_PROXY)</h2>
      {check.data ? (
        <div className="mt-2 space-y-1.5 text-sm text-soft">
          <p>
            The app sees you connecting from <strong className="tnum text-foreground">{check.data.addressSeen}</strong> · proxy hops
            reported: {check.data.forwardedHops} · TRUST_PROXY: {check.data.trustProxy}
          </p>
          <p className="text-xs">
            Once hosted, compare this with your public address (search "what is my IP"). If they match, TRUST_PROXY is right. If
            it shows a private address such as 10.x, 172.16–31.x or 100.64.x, increase TRUST_PROXY by 1. On your own laptop it
            shows 127.0.0.1 or ::1, which is expected.
          </p>
        </div>
      ) : (
        <p className="mt-2 text-sm text-soft">{check.error?.message ?? "Checking…"}</p>
      )}
    </section>
  );
}
