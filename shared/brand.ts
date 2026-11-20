/**
 * The CoachOS mark: a check whose long stroke rises into an arrow ("done,
 * and moving up"). One source for the in-app BrandMark and every image in
 * client/public (run `pnpm brand:assets` after changing it).
 *
 * Drawn on a 64 × 64 grid. Plain data, no runtime dependencies: imported by
 * the browser bundle and by scripts/generate-brand-assets.ts.
 */
/** The accent: calm periwinkle on navy. Keep in step with --brand-lime in client/src/index.css. */
export const BRAND_ACCENT = "#9DB4FF";
export const BRAND_NAVY = "#0B1020";

/** The rising check: tick, then the arrowhead at the top of its long stroke. */
export const MARK_PATHS = ["M15 35l9.5 9.5L47 20", "M36 18.5h12.5V31"] as const;
export const MARK_STROKE_WIDTH = 8;

/** Corner radius of the accent tile on the 64-unit grid. */
export const TILE_RADIUS = 15;

export const BRAND_TAGLINE = "Less admin. Better coaching.";

/**
 * The mark as a standalone SVG document.
 * - `radius`: tile corner radius (0 for icons the OS rounds itself, e.g. Apple's).
 * - `inset`: shrinks the glyph towards the centre, leaving more of the tile around it.
 */
export function markSvg({ size = 64, radius = TILE_RADIUS, inset = 0 }: { size?: number; radius?: number; inset?: number } = {}): string {
  const scale = (64 - inset * 2) / 64;
  const paths = MARK_PATHS.map(
    d =>
      `<path d="${d}" fill="none" stroke="${BRAND_NAVY}" stroke-width="${MARK_STROKE_WIDTH}" stroke-linecap="round" stroke-linejoin="round"/>`
  ).join("");
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64">`,
    `<rect width="64" height="64" rx="${radius}" fill="${BRAND_ACCENT}"/>`,
    `<g transform="translate(${inset} ${inset}) scale(${scale})">${paths}</g>`,
    `</svg>`,
  ].join("");
}
