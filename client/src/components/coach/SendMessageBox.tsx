import { cn } from "@/lib/utils";
import { whatsAppShareLink } from "@/lib/whatsapp";
import { Copy, Send } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";

/**
 * A ready-made message the coach can edit, then send on WhatsApp (straight
 * into the client's chat when their number is saved) or copy.
 */
export function SendMessageBox({
  initialMessage,
  clientName,
  whatsappNumber,
  onSent,
  rows = 6,
  className,
}: {
  initialMessage: string;
  clientName: string;
  whatsappNumber: string | null;
  /** Called once the coach opens WhatsApp or copies the message. */
  onSent?: () => void;
  rows?: number;
  className?: string;
}) {
  const [text, setText] = useState(initialMessage);
  const id = useId();
  const firstName = clientName.trim().split(/\s+/)[0] || clientName;
  const ready = text.trim().length > 0;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text.trim());
      toast.success(`Message copied. Paste it into your chat with ${firstName}.`);
      onSent?.();
    } catch {
      toast.error("Couldn't copy automatically. Select the text and copy it.");
    }
  };

  return (
    <div className={className}>
      <label htmlFor={id} className="sr-only">
        Message to {clientName}
      </label>
      <textarea
        id={id}
        rows={rows}
        maxLength={1500}
        value={text}
        onChange={event => setText(event.target.value)}
        className="field resize-y text-sm leading-relaxed lg:text-sm"
      />
      <div className="mt-2 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        <a
          href={ready ? whatsAppShareLink(text, whatsappNumber) : undefined}
          target="_blank"
          rel="noopener noreferrer"
          aria-disabled={!ready}
          onClick={event => {
            if (!ready) return event.preventDefault();
            onSent?.();
          }}
          className={cn(
            "tap flex items-center justify-center gap-1.5 rounded-xl bg-lime px-3.5 py-2 text-sm font-semibold text-lime-foreground",
            !ready && "pointer-events-none opacity-50"
          )}
        >
          <Send className="h-4 w-4" aria-hidden="true" />
          {whatsappNumber ? `WhatsApp ${firstName}` : "WhatsApp"}
        </a>
        <button
          type="button"
          onClick={copy}
          disabled={!ready}
          className="tap flex items-center justify-center gap-1.5 rounded-xl border border-border px-3 py-2 text-sm font-semibold text-foreground hover:border-lime/50 disabled:opacity-50"
        >
          <Copy className="h-4 w-4" aria-hidden="true" /> Copy
        </button>
      </div>
    </div>
  );
}
