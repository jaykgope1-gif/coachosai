import { STATUS_LABEL, type ClientStatus } from "@shared/coach";
import { cn } from "@/lib/utils";

const STYLES: Record<ClientStatus, { dot: string; text: string; bg: string }> = {
  on_track: {
    dot: "bg-lime",
    text: "text-lime",
    bg: "bg-lime-soft",
  },
  needs_attention: {
    dot: "bg-warn",
    text: "text-warn",
    bg: "bg-warn/12",
  },
  at_risk: {
    dot: "bg-danger",
    text: "text-danger",
    bg: "bg-danger/12",
  },
};

export function StatusPill({
  status,
  className,
  title,
}: {
  status: ClientStatus;
  className?: string;
  title?: string;
}) {
  const style = STYLES[status];
  return (
    <span
      title={title}
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap",
        style.bg,
        style.text,
        className
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", style.dot)} />
      {STATUS_LABEL[status]}
    </span>
  );
}