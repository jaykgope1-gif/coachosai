import { relativeDays } from "@/lib/format";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { programMessage, whatsAppShareLink } from "@/lib/whatsapp";
import type { SavedProgram } from "@shared/coach";
import { CheckCircle2, Copy, ExternalLink, Send, Wand2, X } from "lucide-react";
import { toast } from "sonner";

export function programLink(shareToken: string, origin = window.location.origin): string {
  return `${origin}/program/${shareToken}`;
}

/**
 * The client's assigned program, near the top of their profile. Right after
 * the coach assigns one (justAssigned), it opens with a "send it now" box:
 * assigning doesn't send the client anything by itself.
 */
export function AssignedProgramCard({
  clientId,
  clientName,
  whatsappNumber,
  program,
  justAssigned,
  onSent,
}: {
  clientId: number;
  clientName: string;
  whatsappNumber: string | null;
  program: SavedProgram;
  justAssigned: boolean;
  /** Called after the coach copies or opens WhatsApp (clears the "send it now" box). */
  onSent: () => void;
}) {
  const utils = trpc.useUtils();
  const firstName = clientName.trim().split(/\s+/)[0] || clientName;
  const link = program.shareToken ? programLink(program.shareToken) : null;
  const message = link ? programMessage(clientName, program.title, link) : "";

  const refresh = () => utils.clients.detail.invalidate({ clientId });
  const revoke = trpc.programs.revokeShare.useMutation({
    onSuccess: () => {
      void refresh();
      toast.success("The old program link no longer works. The program is still assigned.");
    },
    onError: error => toast.error(error.message),
  });
  const newLink = trpc.programs.newShareLink.useMutation({
    onSuccess: () => {
      void refresh();
      toast.success("New program link ready to send.");
    },
    onError: error => toast.error(error.message),
  });

  const copy = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(message);
      toast.success(`Program link copied with a short message. Paste it into your chat with ${firstName}.`);
      onSent();
    } catch {
      toast.error(`Couldn't copy automatically. Here's the link: ${link}`, { duration: 15000 });
    }
  };

  return (
    <section
      id="assigned-program"
      className={cn("card-surface animate-rise scroll-mt-20 overflow-hidden", justAssigned && "border-lime/60 ring-2 ring-lime/25")}
      aria-labelledby="assigned-program-title"
    >
      {justAssigned && link && (
        <div className="border-b border-lime/30 bg-lime-soft px-4 py-3">
          <p className="flex items-center gap-2 text-base font-semibold text-lime">
            <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
            Assigned! Now send it to {firstName}
          </p>
          <p className="mt-1 text-sm text-soft-light">
            {firstName} doesn't get anything until you send the link. It opens a page with this program they can keep on their phone or print.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <a
              href={whatsAppShareLink(message, whatsappNumber)}
              target="_blank"
              rel="noopener noreferrer"
              onClick={onSent}
              className="tap flex items-center gap-1.5 rounded-xl bg-lime px-4 py-2 text-sm font-semibold text-lime-foreground"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              {whatsappNumber ? `WhatsApp ${firstName}` : "Send on WhatsApp"}
            </a>
            <button type="button" onClick={copy} className="tap flex items-center gap-1.5 rounded-xl border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-lime/50">
              <Copy className="h-4 w-4" aria-hidden="true" /> Copy link
            </button>
            <button type="button" onClick={onSent} aria-label="Hide this" className="tap flex items-center justify-center rounded-xl px-2 text-soft hover:text-foreground">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-4 pb-3">
        <h2 id="assigned-program-title" className="flex items-center gap-2 text-sm font-semibold">
          <Wand2 className="h-4 w-4 text-soft" aria-hidden="true" />
          Assigned program
        </h2>
        <span className="text-xs text-soft">Updated {relativeDays(program.updatedAt)}</span>
      </div>
      <div className="border-t border-border px-4 py-4">
        <h3 className="text-base font-semibold">{program.title}</h3>
        {program.summary && <p className="mt-1 text-sm text-soft">{program.summary}</p>}

        {link ? (
          <div className="mt-3 flex flex-wrap gap-2">
            {!justAssigned && (
              <>
                <a
                  href={whatsAppShareLink(message, whatsappNumber)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={onSent}
                  className="tap flex items-center gap-1.5 rounded-xl border border-lime/40 bg-lime-soft px-3 py-2 text-sm font-semibold text-lime"
                >
                  <Send className="h-4 w-4" aria-hidden="true" />
                  {whatsappNumber ? `WhatsApp ${firstName}` : "Send on WhatsApp"}
                </a>
                <button type="button" onClick={copy} className="tap flex items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-sm font-semibold text-foreground hover:border-lime/50">
                  <Copy className="h-4 w-4" aria-hidden="true" /> Copy link
                </button>
              </>
            )}
            <a href={link} target="_blank" rel="noreferrer" className="tap flex items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-sm font-semibold text-soft hover:text-foreground">
              <ExternalLink className="h-4 w-4" aria-hidden="true" /> See what {firstName} sees
            </a>
            <button
              type="button"
              onClick={() => window.confirm(`Turn off this program link? ${firstName} won't be able to open it any more. You can make a new link afterwards.`) && revoke.mutate({ programId: program.id })}
              disabled={revoke.isPending}
              className="tap rounded-xl px-3 py-2 text-sm font-semibold text-danger disabled:opacity-60"
            >
              {revoke.isPending ? "Turning off…" : "Turn off link"}
            </button>
          </div>
        ) : (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-sm text-soft">No link for {firstName} at the moment.</span>
            <button
              type="button"
              onClick={() => newLink.mutate({ programId: program.id })}
              disabled={newLink.isPending}
              className="tap rounded-xl border border-lime/40 bg-lime-soft px-3 py-2 text-sm font-semibold text-lime disabled:opacity-60"
            >
              {newLink.isPending ? "Making a link…" : "Make a new link"}
            </button>
          </div>
        )}

        <div className="mt-4 space-y-2">
          {program.days.map(day => (
            <details key={day.id} className="rounded-xl border border-border bg-white/3 px-3 py-2.5">
              <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">
                {day.focus ? `${day.day} — ${day.focus}` : day.day}
                <span className="ml-2 text-xs font-normal text-soft">{day.exercises.length} {day.exercises.length === 1 ? "exercise" : "exercises"}</span>
              </summary>
              <ul className="mt-2.5 space-y-1.5">
                {day.exercises.map(exercise => (
                  <li key={exercise.id} className="flex items-baseline gap-2 text-sm">
                    <span className="flex-1 truncate text-soft-light">{exercise.name}</span>
                    <span className="tnum shrink-0 font-semibold">
                      {exercise.sets} × {exercise.reps}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
