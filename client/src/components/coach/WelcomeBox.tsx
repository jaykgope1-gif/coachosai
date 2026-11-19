import { useCoach } from "@/hooks/useCoach";
import { checkInLinkFor, logLinkFor, welcomeMessage } from "@/lib/clientMessages";
import { PartyPopper, X } from "lucide-react";
import { SendMessageBox } from "./SendMessageBox";

/**
 * Shown on a client's profile right after they're added: one WhatsApp message
 * with a hello from the coach and both private links, so the client is set up
 * before the coach moves on.
 */
export function WelcomeBox({ clientName, whatsappNumber, token, onDone }: { clientName: string; whatsappNumber: string | null; token: string; onDone: () => void }) {
  const { coach } = useCoach();
  const firstName = clientName.trim().split(/\s+/)[0] || clientName;
  return (
    <section className="card-surface animate-rise border-lime/60 p-4 ring-2 ring-lime/25" aria-labelledby="welcome-title">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 id="welcome-title" className="flex items-center gap-2 text-base font-semibold text-lime">
            <PartyPopper className="h-5 w-5" aria-hidden="true" />
            {firstName} is added. Send their welcome
          </h2>
          <p className="mt-1 text-sm text-soft-light">
            One message with a hello from you and their two private links: the weekly check-in and the training log. Edit anything you like.
          </p>
        </div>
        <button type="button" onClick={onDone} aria-label="Hide this" className="tap -my-2 flex items-center justify-center rounded-full text-soft hover:text-foreground">
          <X className="h-4 w-4" />
        </button>
      </div>
      <SendMessageBox
        className="mt-3"
        rows={9}
        initialMessage={welcomeMessage({ clientName, coachName: coach?.name ?? "your coach", checkInLink: checkInLinkFor(token), logLink: logLinkFor(token) })}
        clientName={clientName}
        whatsappNumber={whatsappNumber}
        onSent={onDone}
      />
      {!whatsappNumber && (
        <p className="mt-2 text-xs text-soft">Tip: add {firstName}'s WhatsApp number under Edit client and this opens their chat directly.</p>
      )}
    </section>
  );
}
