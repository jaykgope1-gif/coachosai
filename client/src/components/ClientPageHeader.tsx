import { initials } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * Top of the pages a client sees (check-in, training log, program): their
 * coach's logo (or initials) and name, so it feels like the coach's page.
 */
export function ClientPageHeader({
  coachName,
  coachLogo,
  label,
  className,
  children,
}: {
  coachName: string;
  coachLogo: string | null;
  label: string;
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <header className={cn("flex items-center gap-3", className)}>
      {coachLogo ? (
        <img src={coachLogo} alt={`${coachName} logo`} width={44} height={44} className="h-11 w-11 shrink-0 rounded-xl bg-white/5 object-contain" />
      ) : (
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-lime text-sm font-bold text-lime-foreground" aria-hidden="true">
          {initials(coachName)}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold">{coachName}</span>
        <span className="block truncate text-xs text-soft">{label}</span>
      </span>
      {children}
    </header>
  );
}

/** Small "made with" line at the bottom of client pages, instead of a big product logo at the top. */
export function PoweredBy() {
  return <p className="text-center text-[11px] text-soft">Sent by your coach with CoachOS AI (Beta)</p>;
}
