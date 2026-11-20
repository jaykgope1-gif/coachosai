import { EmptyState } from "@/components/EmptyState";
import { ListSkeleton } from "@/components/Skeletons";
import { Ticket } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Copy, RefreshCw, ShieldCheck, XCircle } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

function formatDate(value: Date | null) {
  return value ? new Date(value).toLocaleDateString() : "Never";
}

export default function AdminInvites() {
  const [label, setLabel] = useState("Beta tester");
  const invites = trpc.admin.invites.list.useQuery();
  const utils = trpc.useUtils();
  const create = trpc.admin.invites.create.useMutation({
    onSuccess: invite => {
      utils.admin.invites.list.invalidate();
      toast.success(`Created ${invite.code}`);
    },
    onError: error => toast.error(error.message),
  });
  const revoke = trpc.admin.invites.revoke.useMutation({
    onSuccess: result => {
      utils.admin.invites.list.invalidate();
      toast.success(result.revoked ? "Invite revoked." : "Invite was already inactive.");
    },
    onError: error => toast.error(error.message),
  });

  const copy = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      toast.success("Invite code copied.");
    } catch {
      toast.error("Could not copy automatically.");
    }
  };

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-lime"><ShieldCheck className="h-5 w-5" /><span className="label-caps">Admin only</span></div>
          <h1 className="mt-2 text-2xl font-semibold">Beta invites</h1>
          <p className="mt-1 text-sm text-soft">Create single-use codes, track redemption, and revoke unused access.</p>
        </div>
        <button type="button" onClick={() => invites.refetch()} className="tap inline-flex items-center gap-2 rounded-xl border border-border px-3 py-2 text-xs font-semibold text-soft hover:text-foreground"><RefreshCw className="h-3.5 w-3.5" /> Refresh</button>
      </header>

      <section className="card-surface p-5">
        <h2 className="text-sm font-semibold">Create one invite</h2>
        <form className="mt-3 flex flex-col gap-3 sm:flex-row" onSubmit={event => { event.preventDefault(); create.mutate({ label: label.trim() || "Beta tester", maxUses: 1 }); }}>
          <input className="field flex-1" value={label} onChange={event => setLabel(event.target.value)} maxLength={160} placeholder="Label, e.g. Coach name" />
          <button type="submit" disabled={create.isPending} className="tap rounded-xl bg-lime px-4 py-2.5 text-sm font-semibold text-lime-foreground disabled:opacity-60">{create.isPending ? "Creating…" : "Create invite"}</button>
        </form>
      </section>

      <section className="card-surface overflow-hidden">
        {invites.isLoading ? <ListSkeleton rows={3} /> : invites.error ? <p className="p-5 text-sm text-danger">{invites.error.message}</p> : invites.data?.length === 0 ? <EmptyState icon={Ticket} title="No invites yet">Create a single-use invite above for each coach you bring into the beta.</EmptyState> : (
          <div className="overflow-x-auto"><table className="w-full min-w-[680px] text-left text-sm"><thead className="border-b border-border text-xs text-soft"><tr><th className="px-5 py-3 font-medium">Code</th><th className="px-5 py-3 font-medium">Label</th><th className="px-5 py-3 font-medium">Uses</th><th className="px-5 py-3 font-medium">Created</th><th className="px-5 py-3 font-medium">Status</th><th className="px-5 py-3" /></tr></thead><tbody>{invites.data?.map(invite => { const exhausted = invite.uses >= invite.maxUses; const revoked = Boolean(invite.revokedAt); const status = revoked ? "Revoked" : exhausted ? "Used" : "Unused"; return <tr key={invite.id} className="border-b border-border last:border-0"><td className="px-5 py-3 font-mono text-xs text-lime">{invite.code}</td><td className="px-5 py-3">{invite.label}{invite.email && <span className="block text-xs text-soft">Only for {invite.email}</span>}</td><td className="px-5 py-3 tnum text-soft">{invite.uses}/{invite.maxUses}</td><td className="px-5 py-3 text-soft">{formatDate(invite.createdAt)}</td><td className="px-5 py-3"><span className={revoked ? "text-danger" : exhausted ? "text-soft" : "text-lime"}>{status}</span></td><td className="px-5 py-3"><div className="flex justify-end gap-2">{!revoked && !exhausted && <><button type="button" onClick={() => copy(invite.code)} aria-label={`Copy ${invite.code}`} className="tap flex items-center justify-center rounded-lg border border-border p-2 text-soft hover:text-foreground"><Copy className="h-3.5 w-3.5" /></button><button type="button" onClick={() => revoke.mutate({ code: invite.code })} aria-label={`Revoke ${invite.code}`} className="tap flex items-center justify-center rounded-lg border border-danger/40 p-2 text-danger"><XCircle className="h-3.5 w-3.5" /></button></>}</div></td></tr>; })}</tbody></table></div>
        )}
      </section>
    </div>
  );
}
