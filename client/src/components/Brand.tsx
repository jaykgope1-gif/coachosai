import { cn } from "@/lib/utils";
import { BRAND_NAVY, MARK_PATHS, MARK_STROKE_WIDTH, TILE_RADIUS } from "@shared/brand";

/** The mark on its own: a check rising into an arrow on a lime tile (see shared/brand.ts). */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn("h-8 w-8 shrink-0", className)} aria-hidden="true">
      <rect width="64" height="64" rx={TILE_RADIUS} fill="var(--brand-lime)" />
      {MARK_PATHS.map(d => (
        <path
          key={d}
          d={d}
          fill="none"
          stroke={BRAND_NAVY}
          strokeWidth={MARK_STROKE_WIDTH}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </svg>
  );
}

/** The wordmark: the logo tile, "CoachOS AI" and (unless compact) the beta badge. */
export function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark />
      <span className="flex items-baseline gap-1.5">
        <span className="text-[17px] font-semibold tracking-tight text-foreground">
          CoachOS
        </span>
        <span className="text-[13px] font-medium text-soft">AI</span>
        {!compact && (
          <span className="rounded-full border border-lime/35 px-1.5 py-px text-[10px] font-semibold tracking-wide text-lime">
            BETA
          </span>
        )}
      </span>
    </span>
  );
}
