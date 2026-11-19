import { EmptyState } from "@/components/EmptyState";
import { ListSkeleton } from "@/components/Skeletons";
import { MessageSquare } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Download, FileText, RefreshCw } from "lucide-react";
import { toast } from "sonner";

function csvCell(value: unknown) {
  return `"${String(value ?? "").replaceAll('"', '""')}"`;
}

export default function AdminFeedback() {
  const feedback = trpc.admin.feedback.useQuery();

  const downloadCsv = () => {
    const rows = feedback.data ?? [];
    const header = ["created_at", "coach", "email", "page", "rating", "message", "device"];
    const body = rows.map(row => [
      new Date(row.createdAt).toISOString(),
      row.coachName,
      row.coachEmail,
      row.page,
      row.rating ?? "",
      row.message,
      row.device,
    ].map(csvCell).join(","));
    const blob = new Blob([[header.map(csvCell).join(","), ...body].join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `coachos-feedback-${new Date().toISOString().slice(0, 10)}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
    toast.success("Feedback CSV downloaded.");
  };

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-lime"><FileText className="h-5 w-5" /><span className="label-caps">Admin only</span></div>
          <h1 className="mt-2 text-2xl font-semibold">Tester feedback</h1>
          <p className="mt-1 text-sm text-soft">Every submission includes the page, rating, timestamp, and device context.</p>
        </div>
        <div className="flex gap-2"><button type="button" onClick={() => feedback.refetch()} className="inline-flex items-center gap-2 rounded-xl border border-border px-3 py-2 text-xs font-semibold text-soft hover:text-foreground"><RefreshCw className="h-3.5 w-3.5" /> Refresh</button><button type="button" onClick={downloadCsv} disabled={!feedback.data?.length} className="inline-flex items-center gap-2 rounded-xl bg-lime px-3 py-2 text-xs font-semibold text-lime-foreground disabled:opacity-50"><Download className="h-3.5 w-3.5" /> Export CSV</button></div>
      </header>
      <section className="card-surface overflow-hidden">
        {feedback.isLoading ? <ListSkeleton rows={3} /> : feedback.error ? <p className="p-5 text-sm text-danger">{feedback.error.message}</p> : feedback.data?.length === 0 ? <EmptyState icon={MessageSquare} title="No feedback yet">Coaches send it from Send feedback in the sidebar or Account.</EmptyState> : <div className="divide-y divide-border">{feedback.data?.map(row => <article key={row.id} className="p-5"><div className="flex flex-wrap items-center justify-between gap-2"><div className="text-sm font-semibold">{row.coachName} <span className="font-normal text-soft">· {row.coachEmail}</span></div><time className="text-xs text-soft">{new Date(row.createdAt).toLocaleString()}</time></div><div className="mt-2 flex flex-wrap gap-2 text-xs text-soft"><span className="rounded-full border border-border px-2 py-1">{row.page}</span>{row.rating && <span className="rounded-full border border-lime/30 px-2 py-1 text-lime">Rating {row.rating}/5</span>}<span className="truncate rounded-full border border-border px-2 py-1">{row.device}</span></div><p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-soft-light">{row.message}</p></article>)}</div>}
      </section>
    </div>
  );
}
