import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { whatsAppShareLink } from "@/lib/whatsapp";
import { Copy, MessageCircleReply, RefreshCw, Send, Sparkles, X } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { toast } from "sonner";

type Tone = "friendly" | "direct" | "short";
const TONES: { key: Tone; label: string }[] = [
  { key: "friendly", label: "Friendly" },
  { key: "direct", label: "Direct" },
  { key: "short", label: "Short" },
];
const TONE_KEY = "coachos.replyTone";

function savedTone(): Tone {
  try {
    const value = window.localStorage.getItem(TONE_KEY);
    return value === "direct" || value === "short" ? value : "friendly";
  } catch {
    return "friendly";
  }
}

/**
 * "Suggest a reply" for one check-in: the AI drafts a WhatsApp message in the
 * coach's chosen tone, the coach edits it, then copies it or opens WhatsApp.
 * Using the reply marks the check-in as read.
 */
export function SuggestedReply({ checkInId, clientName, onUsed }: { checkInId: number; clientName: string; onUsed: () => void }) {
  const [open, setOpen] = useState(false);
  const [tone, setTone] = useState<Tone>(savedTone);
  const [text, setText] = useState("");
  const textId = useId();

  const suggest = trpc.checkIns.suggestReply.useMutation({
    onSuccess: result => setText(result.reply),
  });

  const generate = (nextTone: Tone = tone) => {
    if (suggest.isPending) return;
    suggest.mutate({ checkInId, tone: nextTone });
  };

  useEffect(() => {
    try {
      window.localStorage.setItem(TONE_KEY, tone);
    } catch {
      // Storage blocked: the tone just resets next visit.
    }
  }, [tone]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text.trim());
      toast.success(`Reply copied. Paste it into your chat with ${clientName}.`);
      onUsed();
    } catch {
      toast.error("Couldn't copy automatically. Select the text and copy it.");
    }
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          if (!text) generate();
        }}
        className="tap inline-flex items-center gap-1.5 rounded-xl border border-lime/40 bg-lime-soft px-3 py-1.5 text-sm font-semibold text-lime transition-colors hover:bg-lime/20"
      >
        <MessageCircleReply className="h-4 w-4" aria-hidden="true" />
        Suggest a reply
      </button>
    );
  }

  return (
    <section className="mt-3 rounded-xl border border-lime/30 bg-white/3 p-3" aria-label={`Suggested reply to ${clientName}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold">
            <Sparkles className="h-4 w-4 text-lime" aria-hidden="true" />
            Suggested reply
          </h3>
          <p className="mt-0.5 text-xs text-soft">AI draft in your voice. Check it and edit before sending.</p>
        </div>
        <button type="button" onClick={() => setOpen(false)} aria-label="Close suggested reply" className="tap -my-2 flex items-center justify-center rounded-full text-soft hover:text-foreground">
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-2 inline-flex rounded-full border border-border bg-white/4 p-0.5" role="group" aria-label="Tone">
        {TONES.map(option => (
          <button
            key={option.key}
            type="button"
            aria-pressed={tone === option.key}
            disabled={suggest.isPending}
            onClick={() => {
              if (option.key === tone) return;
              setTone(option.key);
              generate(option.key);
            }}
            className={cn(
              "tap rounded-full px-3 py-1.5 text-sm font-semibold transition-colors disabled:opacity-60",
              tone === option.key ? "bg-lime text-lime-foreground" : "text-soft hover:text-foreground"
            )}
          >
            {option.label}
          </button>
        ))}
      </div>

      <label htmlFor={textId} className="sr-only">
        Reply to {clientName}
      </label>
      {suggest.isPending ? (
        <div role="status" className="mt-3 space-y-2" aria-live="polite">
          <span className="sr-only">Writing a reply…</span>
          <div className="shimmer h-4 w-11/12 rounded-md" />
          <div className="shimmer h-4 w-full rounded-md" />
          <div className="shimmer h-4 w-2/3 rounded-md" />
        </div>
      ) : suggest.error && !text ? (
        <p role="alert" className="mt-3 text-sm text-danger">
          {suggest.error.message}
        </p>
      ) : (
        <textarea
          id={textId}
          rows={Math.min(10, Math.max(4, Math.ceil(text.length / 34) + 1))}
          maxLength={1000}
          value={text}
          onChange={event => setText(event.target.value)}
          className="field mt-3 resize-y leading-relaxed"
        />
      )}

      <div className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        <button
          type="button"
          onClick={copy}
          disabled={suggest.isPending || !text.trim()}
          className="tap flex items-center justify-center gap-1.5 rounded-xl bg-lime px-3.5 py-2 text-sm font-semibold text-lime-foreground disabled:opacity-50"
        >
          <Copy className="h-4 w-4" aria-hidden="true" /> Copy reply
        </button>
        <a
          href={text.trim() ? whatsAppShareLink(text) : undefined}
          target="_blank"
          rel="noopener noreferrer"
          aria-disabled={suggest.isPending || !text.trim()}
          onClick={event => {
            if (suggest.isPending || !text.trim()) return event.preventDefault();
            onUsed();
          }}
          className={cn(
            "tap flex items-center justify-center gap-1.5 rounded-xl border border-border px-3 py-2 text-sm font-semibold text-foreground hover:border-lime/50",
            (suggest.isPending || !text.trim()) && "pointer-events-none opacity-50"
          )}
        >
          <Send className="h-4 w-4" aria-hidden="true" /> WhatsApp
        </a>
        <button
          type="button"
          onClick={() => generate()}
          disabled={suggest.isPending}
          className="tap col-span-2 flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold text-soft hover:text-foreground disabled:opacity-50 sm:col-span-1"
        >
          <RefreshCw className={cn("h-4 w-4", suggest.isPending && "animate-spin")} aria-hidden="true" /> Try again
        </button>
      </div>
    </section>
  );
}
