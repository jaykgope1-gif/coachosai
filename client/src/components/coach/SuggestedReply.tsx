import { trpc } from "@/lib/trpc";
import { MessageCircleReply } from "lucide-react";
import { useState } from "react";
import { ComposeButton, MessageComposer } from "./MessageComposer";

/**
 * "Suggest a reply" for one check-in: the AI drafts a WhatsApp reply in the
 * coach's chosen tone. Using it (copy or WhatsApp) marks the check-in read.
 */
export function SuggestedReply({
  checkInId,
  clientName,
  whatsappNumber,
  onUsed,
}: {
  checkInId: number;
  clientName: string;
  whatsappNumber: string | null;
  onUsed: () => void;
}) {
  const [open, setOpen] = useState(false);
  const suggest = trpc.checkIns.suggestReply.useMutation();

  if (!open) {
    return (
      <ComposeButton onClick={() => setOpen(true)} icon={<MessageCircleReply className="h-4 w-4" aria-hidden="true" />}>
        Suggest a reply
      </ComposeButton>
    );
  }
  return (
    <MessageComposer
      title="Suggested reply"
      clientName={clientName}
      whatsappNumber={whatsappNumber}
      requestDraft={async tone => (await suggest.mutateAsync({ checkInId, tone })).reply}
      onUsed={onUsed}
      onClose={() => setOpen(false)}
    />
  );
}
