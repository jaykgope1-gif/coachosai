import { trpc } from "@/lib/trpc";
import { toCsv } from "@shared/clientData";
import { Download, Mail, Trash2 } from "lucide-react";
import { toast } from "sonner";

/** Founder-only: emails left on the landing page's "Join the beta" form. */
export default function AdminSignups() {
  const signups = trpc.admin.betaSignups.list.useQuery();
  const utils = trpc.useUtils();
  const remove = trpc.admin.betaSignups.delete.useMutation({
    onSuccess: () => {
      toast.success("Removed.");
      void utils.admin.betaSignups.list.invalidate();
    },
    onError: error => toast.error(error.message),
  });
  const rows = signups.data ?? [];

  const download = () => {
    const blob = new Blob([`﻿${toCsv([["joined (UTC)", "email", "first name"], ...rows.map(row => [row.createdAt, row.email, row.name ?? ""])])}`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `coachos-beta-signups-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <header className="animate-rise">
        <div className="pulse-rule mb-4" />
        <h1 className="text-2xl font-semibold sm:text-[28px]">Beta sign-ups</h1>
        <p className="mt-2 text-sm text-soft">People who asked to join from the landing page. Send them an invite from Beta invites.</p>
      </header>
      <section className="card-surface overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4 pb-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <Mail className="h-4 w-4 text-soft" /> {rows.length} {rows.length === 1 ? "person" : "people"}
          </h2>
          <button type="button" disabled={rows.length === 0} onClick={download} className="flex min-h-11 items-center gap-1.5 rounded-xl border border-border px-3 text-xs font-semibold text-soft hover:text-foreground disabled:opacity-40">
            <Download className="h-3.5 w-3.5" /> Download CSV
          </button>
        </div>
        {signups.isLoading ? (
          <div className="shimmer m-4 h-20 rounded-xl" />
        ) : signups.error ? (
          <p className="border-t border-border px-4 py-5 text-sm text-soft">{signups.error.message}</p>
        ) : rows.length === 0 ? (
          <p className="border-t border-border px-4 py-5 text-sm text-soft">Nobody yet.</p>
        ) : (
          <ul className="border-t border-border">
            {rows.map(row => (
              <li key={row.id} className="flex items-center gap-3 border-b border-border px-4 py-3 last:border-b-0">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{row.email}</span>
                  <span className="block text-xs text-soft">
                    {row.name ? `${row.name} · ` : ""}
                    {new Date(row.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}
                  </span>
                </span>
                <button
                  type="button"
                  aria-label={`Remove ${row.email}`}
                  disabled={remove.isPending}
                  onClick={() => window.confirm(`Remove ${row.email} from the list?`) && remove.mutate({ id: row.id })}
                  className="flex h-11 w-11 items-center justify-center rounded-xl text-soft hover:text-danger"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
