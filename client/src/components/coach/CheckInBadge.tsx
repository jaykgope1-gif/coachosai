import { flagLabel } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { CheckInRecord } from "@shared/coach";
import { CheckCircle2, Clock3, TriangleAlert } from "lucide-react";

/**
 * A check-in's state as icon + words, never colour alone:
 * "Summary pending", "Needs a look" or "All good".
 */
export function CheckInBadge({ checkIn, className }: { checkIn: Pick<CheckInRecord, "summaryPending" | "flag">; className?: string }) {
  const [Icon, label, tone] = checkIn.summaryPending
    ? [Clock3, "Summary pending", "bg-warn/12 text-warn"]
    : checkIn.flag === "attention"
      ? [TriangleAlert, flagLabel("attention"), "bg-warn/12 text-warn"]
      : [CheckCircle2, flagLabel("ok"), "bg-lime-soft text-lime"];
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap", tone, className)}>
      <Icon className="h-3 w-3" aria-hidden="true" />
      {label}
    </span>
  );
}
