import { initials } from "@/lib/format";

/**
 * Top of the client's own pages: who this is from, so the page feels like
 * the coach's, not an app's. CoachOS stays small, in the footer.
 */
export function ClientPageHeader({ coachName, context }: { coachName: string; context: string }) {
  return (
    <div className="flex items-center gap-3">
      <span
        aria-hidden="true"
        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-lime text-base font-bold text-lime-foreground"
      >
        {initials(coachName) || "C"}
      </span>
      <div className="min-w-0">
        <p className="truncate text-lg leading-tight font-semibold">{coachName}</p>
        <p className="text-sm text-soft">Your coach · {context}</p>
      </div>
    </div>
  );
}
