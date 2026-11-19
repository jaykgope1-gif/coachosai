import { STATUS_LABEL, type ClientStatus } from "@shared/coach";
import { cn } from "@/lib/utils";
import { CircleCheck, CircleAlert, OctagonAlert, type LucideIcon } from "lucide-react";

const ICONS: Record<ClientStatus, LucideIcon> = { on_track: CircleCheck, needs_attention: CircleAlert, at_risk: OctagonAlert };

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
  const Icon = ICONS[status];
  return (
    <span
      title={title}
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap",
        style.bg,
        style.text,
        className
      )}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      {STATUS_LABEL[status]}
    </span>
  );
}