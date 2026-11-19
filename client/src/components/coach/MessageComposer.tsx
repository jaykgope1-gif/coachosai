import { cn } from "@/lib/utils";
import { whatsAppShareLink } from "@/lib/whatsapp";
import { Copy, RefreshCw, Send, Sparkles, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";

export type Tone = "friendly" | "direct" | "short";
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
 * An AI-drafted WhatsApp message the coach can re-tone, edit, copy, or open
 * in WhatsApp: straight into the client's chat when their number is saved.
 * Used for check-in replies and drop-off nudges. Nothing is stored.
 */
export function MessageComposer({
  title,
  clientName,
  whatsappNumber,
  requestDraft,
  onUsed,
  onClose,
}: {
  title: string;
  clientName: string;
  whatsappNumber: string | null;
  /** Asks the server for a draft in this tone; rejects with a readable message. */
  requestDraft: (tone: Tone) => Promise<string>;
  /** Called once the coach copies the message or opens WhatsApp. */
  onUsed?: () => void;
  onClose: () => void;
}) {
  const [tone, setTone] = useState<Tone>(savedTone);
  const [text, setText] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const textId = useId();
  const latestRequest = useRef(0);
  const firstName = clientName.trim().split(/\s+/)[0] || clientName;

  const generate = async (nextTone: Tone) => {
    const request = ++latestRequest.current;
    setPending(true);
    setError(null);
    try {
      const draft = await requestDraft(nextTone);
      if (request === latestRequest.current) setText(draft);
    } catch (problem) {
      if (request === latestRequest.current) setError(problem instanceof Error ? problem.message : "Something went wrong. Please try again.");
    } finally {
      if (request === latestRequest.current) setPending(false);
    }
  };

  // Draft straight away when the composer opens.
  useEffect(() => {
    void generate(tone);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    try {
      window.localStorage.setItem(TONE_KEY, tone);
    } catch {
      // Storage blocked: the tone just resets next visit.
    }
  }, [tone]);

  const ready = !pending && text.trim().length > 0;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text.trim());
      toast.success(`Message copied. Paste it into your chat with ${firstName}.`);
      onUsed?.();
    } catch {
      toast.error("Couldn't copy automatically. Select the text and copy it.");
    }
  };

  return (
    <section className="mt-3 rounded-xl border border-lime/30 bg-white/3 p-3" aria-label={`${title} for ${clientName}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold">
            <Sparkles className="h-4 w-4 text-lime" aria-hidden="true" />
            {title}
          </h3>
          <p className="mt-0.5 text-xs text-soft">AI draft in your voice. Check it and edit before sending.</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="tap -my-2 flex items-center justify-center rounded-full text-soft hover:text-foreground">
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-2 inline-flex rounded-full border border-border bg-white/4 p-0.5" role="group" aria-label="Tone">
        {TONES.map(option => (
          <button
            key={option.key}
            type="button"
            aria-pressed={tone === option.key}
            disabled={pending}
            onClick={() => {
              if (option.key === tone) return;
              setTone(option.key);
              void generate(option.key);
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
        Message to {clientName}
      </label>
      {pending ? (
        <div role="status" className="mt-3 space-y-2" aria-live="polite">
          <span className="sr-only">Writing a message…</span>
          <div className="shimmer h-4 w-11/12 rounded-md" />
          <div className="shimmer h-4 w-full rounded-md" />
          <div className="shimmer h-4 w-2/3 rounded-md" />
        </div>
      ) : error && !text ? (
        <p role="alert" className="mt-3 text-sm text-danger">
          {error}
        </p>
      ) : (
        <textarea
          id={textId}
          rows={Math.min(10, Math.max(4, Math.ceil(text.length / 34) + 1))}
          maxLength={1500}
          value={text}
          onChange={event => setText(event.target.value)}
          className="field mt-3 resize-y leading-relaxed lg:max-h-60"
        />
      )}

      <div className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        <a
          href={ready ? whatsAppShareLink(text, whatsappNumber) : undefined}
          target="_blank"
          rel="noopener noreferrer"
          aria-disabled={!ready}
          onClick={event => {
            if (!ready) return event.preventDefault();
            onUsed?.();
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
        <button
          type="button"
          onClick={() => void generate(tone)}
          disabled={pending}
          className="tap col-span-2 flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold text-soft hover:text-foreground disabled:opacity-50 sm:col-span-1"
        >
          <RefreshCw className={cn("h-4 w-4", pending && "animate-spin")} aria-hidden="true" /> Try again
        </button>
      </div>
      {!whatsappNumber && (
        <p className="mt-2 text-xs text-soft">
          Tip: save {firstName}'s WhatsApp number under Edit client and this button opens their chat directly.
        </p>
      )}
    </section>
  );
}

/** The button that opens a composer: the same look everywhere. */
export function ComposeButton({ onClick, icon, children }: { onClick: () => void; icon: ReactNode; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="tap inline-flex items-center gap-1.5 rounded-xl border border-lime/40 bg-lime-soft px-3 py-1.5 text-sm font-semibold text-lime transition-colors hover:bg-lime/20"
    >
      {icon}
      {children}
    </button>
  );
}
