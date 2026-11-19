import { ListSkeleton } from "@/components/Skeletons";
import { relativeDays } from "@/lib/format";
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
        <p className="mt-2 text-sm text-soft">Founder only. Reset a coach's password when they're locked out; no email is sent.</p>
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
                  <div className="truncate text-xs text-soft">
                    {coach.email} · last signed in {relativeDays(new Date(coach.lastSignedIn).toISOString()).toLowerCase()}
                  </div>
                </div>
                {!coach.isAdmin && (
                  <button
                    type="button"
                    disabled={reset.isPending}
                    onClick={() => resetFor(coach)}
                    className="rounded-xl border border-border px-3 py-1.5 text-xs font-semibold text-soft hover:text-foreground disabled:opacity-50"
                  >
                    Reset password
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <ConnectionCheck />
    </div>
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
