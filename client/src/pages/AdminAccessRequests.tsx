import { EmptyState } from "@/components/EmptyState";
import { ListSkeleton } from "@/components/Skeletons";
import { relativeDays } from "@/lib/format";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { whatsAppShareLink } from "@/lib/whatsapp";
import { formatWhatsAppNumber } from "@shared/whatsapp";
import { REQUEST_ACCESS_ANCHOR, inviteMessage, type AccessRequestStatus } from "@shared/access";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../server/routers";
import { Copy, Mail, MessageCircle, Trash2, UserPlus } from "lucide-react";
import { toast } from "sonner";

type AccessRequestRow = inferRouterOutputs<AppRouter>["admin"]["accessRequests"]["list"][number];

const STATUS: Record<AccessRequestStatus, { label: string; tone: string }> = {
  new: { label: "New", tone: "bg-lime-soft text-lime" },
  invited: { label: "Invited", tone: "bg-white/6 text-soft-light" },
  dismissed: { label: "Dismissed", tone: "bg-white/4 text-soft" },
};

async function copy(text: string, what: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(`${what} copied.`);
  } catch {
    toast.error("Could not copy automatically.");
  }
}

function RequestRow({ request }: { request: AccessRequestRow }) {
  const utils = trpc.useUtils();
  const refresh = () => {
    void utils.admin.accessRequests.list.invalidate();
    void utils.admin.invites.list.invalidate();
  };
  const invite = trpc.admin.accessRequests.invite.useMutation({
    onSuccess: () => {
      refresh();
      toast.success(`Invite created for ${request.name}. Now send it below.`);
    },
    onError: error => toast.error(error.message),
  });
  const dismiss = trpc.admin.accessRequests.dismiss.useMutation({ onSuccess: refresh, onError: error => toast.error(error.message) });
  const remove = trpc.admin.accessRequests.delete.useMutation({
    onSuccess: () => {
      refresh();
      toast.success("Request deleted.");
    },
    onError: error => toast.error(error.message),
  });

  const status = STATUS[request.status];
  const code = request.inviteCode;
  const message = code ? inviteMessage(request.name, window.location.origin, code) : "";
  const busy = invite.isPending || dismiss.isPending || remove.isPending;

  return (
    <li className="border-t border-border px-4 py-4 first:border-t-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-base font-semibold">{request.name}</span>
        <span className={cn("rounded-full px-2.5 py-1 text-xs font-semibold", status.tone)}>{status.label}</span>
        <span className="text-xs text-soft">{relativeDays(new Date(request.updatedAt).toISOString())}</span>
      </div>
      <p className="mt-1 text-sm text-soft-light">
        <span className="break-all">{request.email}</span>
        {request.whatsappNumber && <span className="whitespace-nowrap"> · {formatWhatsAppNumber(request.whatsappNumber)}</span>}
      </p>
      <p className="mt-0.5 text-sm text-soft">
        {request.coachingType} · {request.clientCount} clients
      </p>

      {code && (
        <div className="mt-3 rounded-xl border border-border bg-white/3 px-3 py-2.5">
          <p className="text-xs text-soft">
            Invite code <span className="font-mono text-soft-light">{code}</span>
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {request.whatsappNumber && (
              <a href={whatsAppShareLink(message, request.whatsappNumber)} target="_blank" rel="noreferrer" className="tap inline-flex items-center gap-2 rounded-xl bg-lime px-3.5 py-2 text-sm font-semibold text-lime-foreground">
                <MessageCircle className="h-4 w-4" aria-hidden="true" /> Send on WhatsApp
              </a>
            )}
            <a
              href={`mailto:${request.email}?subject=${encodeURIComponent("Your CoachOS AI beta invite")}&body=${encodeURIComponent(message)}`}
              className={cn(
                "tap inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold",
                request.whatsappNumber ? "border border-border text-soft-light hover:text-foreground" : "bg-lime text-lime-foreground"
              )}
            >
              <Mail className="h-4 w-4" aria-hidden="true" /> Email
            </a>
            <button type="button" onClick={() => copy(message, "Invite message")} className="tap inline-flex items-center gap-2 rounded-xl border border-border px-3.5 py-2 text-sm font-semibold text-soft-light hover:text-foreground">
              <Copy className="h-4 w-4" aria-hidden="true" /> Copy message
            </button>
          </div>
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        {request.status !== "invited" && (
          <button type="button" disabled={busy} onClick={() => invite.mutate({ id: request.id })} className="tap inline-flex items-center gap-2 rounded-xl bg-lime px-3.5 py-2 text-sm font-semibold text-lime-foreground disabled:opacity-60">
            <UserPlus className="h-4 w-4" aria-hidden="true" /> {invite.isPending ? "Creating…" : "Create invite"}
          </button>
        )}
        {request.status === "new" && (
          <button type="button" disabled={busy} onClick={() => dismiss.mutate({ id: request.id })} className="tap rounded-xl border border-border px-3.5 py-2 text-sm font-semibold text-soft hover:text-foreground disabled:opacity-60">
            Dismiss
          </button>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            if (window.confirm(`Delete ${request.name}'s request? Their name and contact details are removed. An invite already sent still works.`)) remove.mutate({ id: request.id });
          }}
          className="tap inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold text-soft hover:text-danger disabled:opacity-60"
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" /> Delete
        </button>
      </div>
    </li>
  );
}

/**
 * Founder-only: coaches who asked for access on the landing page. "Create
 * invite" makes a single-use code and a ready-made WhatsApp or email message
 * with a sign-up link that fills the code in.
 */
export default function AdminAccessRequests() {
  const requests = trpc.admin.accessRequests.list.useQuery();
  const rows = requests.data ?? [];
  const fresh = rows.filter(row => row.status === "new").length;
  const landingLink = `${window.location.origin}/`;

  return (
    <div className="space-y-5">
      <header className="animate-rise">
        <div className="pulse-rule mb-4" />
        <h1 className="text-2xl font-semibold sm:text-[28px]">Access requests</h1>
        <p className="mt-2 text-sm text-soft">
          Founder only. Coaches who asked to join from the landing page.{" "}
          {rows.length > 0 && (fresh === 1 ? "1 is waiting for an invite." : `${fresh} are waiting for an invite.`)}
        </p>
      </header>

      <section className="card-surface flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="min-w-0">
          <p className="text-sm font-semibold">Your link for Instagram</p>
          <p className="mt-0.5 truncate font-mono text-sm text-lime">{landingLink}</p>
        </div>
        <button type="button" onClick={() => copy(landingLink, "Link")} className="tap inline-flex items-center gap-2 rounded-xl border border-border px-3.5 py-2 text-sm font-semibold text-soft-light hover:text-foreground">
          <Copy className="h-4 w-4" aria-hidden="true" /> Copy link
        </button>
      </section>

      <section className="card-surface overflow-hidden">
        {requests.isLoading ? (
          <ListSkeleton rows={3} />
        ) : requests.error ? (
          <div className="p-5">
            <p className="text-sm text-soft">{requests.error.message}</p>
            <button type="button" onClick={() => requests.refetch()} className="tap mt-3 rounded-xl bg-lime px-4 py-2 text-sm font-semibold text-lime-foreground">
              Try again
            </button>
          </div>
        ) : rows.length === 0 ? (
          <EmptyState icon={UserPlus} title="No requests yet">
            Share your link on Instagram. Coaches who fill in "Request beta access" (at <span className="font-mono">/#{REQUEST_ACCESS_ANCHOR}</span>) appear here.
          </EmptyState>
        ) : (
          <ul>
            {rows.map(row => (
              <RequestRow key={row.id} request={row} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
