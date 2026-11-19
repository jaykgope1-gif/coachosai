import { withCheckInLink } from "@/lib/whatsapp";
import { trpc } from "@/lib/trpc";
import { HeartHandshake } from "lucide-react";
import { useState } from "react";
import { ComposeButton, MessageComposer } from "./MessageComposer";

/**
 * "Send a nudge" for a client showing early signs of dropping off: the AI
 * drafts a supportive message; the page adds their check-in link when they've
 * gone quiet; WhatsApp opens straight into their chat if the number is saved.
 */
export function NudgeComposer({
  clientId,
  clientName,
  whatsappNumber,
  checkInToken,
  startOpen = false,
  onClose,
}: {
  clientId: number;
  clientName: string;
  whatsappNumber: string | null;
  checkInToken: string;
  startOpen?: boolean;
  onClose?: () => void;
}) {
  const [open, setOpen] = useState(startOpen);
  const suggest = trpc.clients.suggestNudge.useMutation();

  if (!open) {
    return (
      <ComposeButton onClick={() => setOpen(true)} icon={<HeartHandshake className="h-4 w-4" aria-hidden="true" />}>
        Send a nudge
      </ComposeButton>
    );
  }
  return (
    <MessageComposer
      title={`Nudge for ${clientName}`}
      clientName={clientName}
      whatsappNumber={whatsappNumber}
      requestDraft={async tone => {
        const { message, addCheckInLink } = await suggest.mutateAsync({ clientId, tone });
        return addCheckInLink ? withCheckInLink(message, checkInToken) : message;
      }}
      onClose={() => {
        setOpen(false);
        onClose?.();
      }}
    />
  );
}
