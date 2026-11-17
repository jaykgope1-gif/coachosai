import { cn } from "@/lib/utils";
import { checkInReminderText, whatsappLink } from "@shared/clientData";
import { Copy, MessageCircle } from "lucide-react";
import { toast } from "sonner";

/**
 * Check-in reminder: opens WhatsApp with the message ready when the client has
 * a phone number (the coach presses send), otherwise copies the message.
 * Nothing is ever sent automatically.
 */
export function ReminderButton({
  clientName,
  phone,
  checkInToken,
  className,
}: {
  clientName: string;
  phone: string | null;
  checkInToken: string;
  className?: string;
}) {
  const text = checkInReminderText(clientName, `${window.location.origin}/check-in/${checkInToken}`);
  const style = cn(
    "flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors",
    className
  );

  if (phone) {
    return (
      <a
        href={whatsappLink(phone, text)}
        target="_blank"
        rel="noopener noreferrer"
        className={cn(style, "border-[#25D366]/50 bg-[#25D366]/12 text-[#4ade80] hover:bg-[#25D366]/20")}
      >
        <MessageCircle className="h-3.5 w-3.5" /> Remind on WhatsApp
      </a>
    );
  }
  return (
    <button
      type="button"
      title="No phone number on file: copy the reminder and send it your usual way"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          toast.success("Reminder copied, with their check-in link.");
        } catch {
          toast.error("Couldn't copy. Open the client and copy their check-in link instead.");
        }
      }}
      className={cn(style, "border-border bg-background/40 text-soft hover:text-foreground")}
    >
      <Copy className="h-3.5 w-3.5" /> Copy message
    </button>
  );
}
