import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useCoach } from "@/hooks/useCoach";
import { welcomeMessage } from "@/lib/clientMessages";
import { trpc } from "@/lib/trpc";
import { programMessage, whatsAppShareLink } from "@/lib/whatsapp";
import { ChevronDown, ClipboardCheck, Dumbbell, ExternalLink, RefreshCcw, Scale, Send, Share2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

async function copy(link: string, what: string) {
  try {
    await navigator.clipboard.writeText(link);
    toast.success(`${what} copied. Paste it into WhatsApp, a text or an email.`);
  } catch {
    toast.error(`Couldn't copy automatically. Here it is to copy by hand: ${link}`, { duration: 15000 });
  }
}

/**
 * Everything a coach sends a client, in one place: the check-in link, the
 * training log link, and (behind a confirmation, because it breaks the links
 * already sent) making new links.
 */
export function ShareWithClientMenu({
  clientId,
  clientName,
  token,
  whatsappNumber = null,
  program = null,
}: {
  clientId: number;
  clientName: string;
  token: string;
  whatsappNumber?: string | null;
  /** The assigned program's link, when there is one to share. */
  program?: { title: string; link: string } | null;
}) {
  const utils = trpc.useUtils();
  const { coach } = useCoach();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const checkInLink = `${window.location.origin}/check-in/${token}`;
  const logLink = `${window.location.origin}/log/${token}`;

  const rotate = trpc.clients.rotateCheckInLink.useMutation({
    onSuccess: async () => {
      setConfirmOpen(false);
      await Promise.all([utils.clients.detail.invalidate({ clientId }), utils.clients.list.invalidate()]);
      toast.success(`New links made. The old ones no longer work: send ${clientName} the new check-in and training log links.`);
    },
    onError: error => toast.error(error.message),
  });

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="tap flex items-center gap-1.5 rounded-xl border border-border px-3.5 py-2 text-sm font-semibold text-foreground transition-colors hover:border-lime/50 data-[state=open]:border-lime/50"
          >
            <Share2 className="h-4 w-4" aria-hidden="true" />
            Share with client
            <ChevronDown className="h-4 w-4 text-soft" aria-hidden="true" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-72 border-border bg-card p-1.5 text-foreground">
          <DropdownMenuLabel className="text-xs font-semibold text-soft">Private links for {clientName}</DropdownMenuLabel>
          <DropdownMenuItem
            className="min-h-11 gap-2.5 rounded-lg text-sm"
            onSelect={() =>
              window.open(
                whatsAppShareLink(welcomeMessage({ clientName, coachName: coach?.name ?? "your coach", checkInLink, logLink }), whatsappNumber),
                "_blank",
                "noopener"
              )
            }
          >
            <Send className="h-4 w-4 text-lime" aria-hidden="true" />
            <span>
              Send welcome message
              <span className="block text-xs text-soft">Both links in one WhatsApp message</span>
            </span>
          </DropdownMenuItem>
          <DropdownMenuItem className="min-h-11 gap-2.5 rounded-lg text-sm" onSelect={() => void copy(checkInLink, "Check-in link")}>
            <ClipboardCheck className="h-4 w-4 text-lime" aria-hidden="true" />
            <span>
              Copy check-in link
              <span className="block text-xs text-soft">Their weekly five questions</span>
            </span>
          </DropdownMenuItem>
          <DropdownMenuItem className="min-h-11 gap-2.5 rounded-lg text-sm" onSelect={() => void copy(logLink, "Training log link")}>
            <Scale className="h-4 w-4 text-lime" aria-hidden="true" />
            <span>
              Copy training log link
              <span className="block text-xs text-soft">Bodyweight and lifts</span>
            </span>
          </DropdownMenuItem>
          {program && (
            <>
              <DropdownMenuSeparator className="bg-border" />
              <DropdownMenuItem
                className="min-h-11 gap-2.5 rounded-lg text-sm"
                onSelect={() => window.open(whatsAppShareLink(programMessage(clientName, program.title, program.link), whatsappNumber), "_blank", "noopener")}
              >
                <Send className="h-4 w-4 text-lime" aria-hidden="true" />
                <span>
                  Send program on WhatsApp
                  <span className="block text-xs text-soft">{program.title}</span>
                </span>
              </DropdownMenuItem>
              <DropdownMenuItem className="min-h-11 gap-2.5 rounded-lg text-sm" onSelect={() => void copy(program.link, "Program link")}>
                <Dumbbell className="h-4 w-4 text-lime" aria-hidden="true" />
                Copy program link
              </DropdownMenuItem>
              <DropdownMenuSeparator className="bg-border" />
            </>
          )}
          <DropdownMenuItem className="min-h-11 gap-2.5 rounded-lg text-sm" onSelect={() => window.open(checkInLink, "_blank", "noopener")}>
            <ExternalLink className="h-4 w-4 text-soft" aria-hidden="true" />
            Preview their check-in page
          </DropdownMenuItem>
          <DropdownMenuSeparator className="bg-border" />
          <DropdownMenuItem
            className="min-h-11 gap-2.5 rounded-lg text-sm text-danger focus:text-danger"
            onSelect={() => setConfirmOpen(true)}
          >
            <RefreshCcw className="h-4 w-4" aria-hidden="true" />
            <span>
              Revoke old links…
              <span className="block text-xs text-soft">If a link was shared by mistake</span>
            </span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <AlertDialog open={confirmOpen} onOpenChange={open => !rotate.isPending && setConfirmOpen(open)}>
        <AlertDialogContent className="border-border bg-card text-foreground">
          <AlertDialogHeader>
            <AlertDialogTitle>Revoke {clientName}'s links?</AlertDialogTitle>
            <AlertDialogDescription className="text-soft">
              The check-in and training log links you've already sent stop working straight away, and new ones are made.
              You'll need to send {clientName} the new links. Their past check-ins and logs are kept.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={rotate.isPending} className="tap border-border bg-transparent text-foreground hover:bg-white/5">
              Keep current links
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={rotate.isPending}
              onClick={event => {
                event.preventDefault(); // stay open until the server has answered
                rotate.mutate({ clientId });
              }}
              className="tap bg-danger text-lime-foreground hover:bg-danger/90"
            >
              {rotate.isPending ? "Revoking…" : "Revoke and make new links"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
