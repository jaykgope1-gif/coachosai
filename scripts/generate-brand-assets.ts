/**
 * Rebuilds the logo files in client/public from shared/brand.ts:
 *   favicon.svg, logo.png (512), apple-touch-icon.png (180), og-image.png (1200 × 630).
 *
 * Run with `pnpm brand:assets` and commit the results. The social preview uses
 * the Inter font when it is installed (falls back to the system sans-serif).
 */
import { writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { BRAND_ACCENT, BRAND_NAVY, BRAND_TAGLINE, markSvg } from "../shared/brand";

const PUBLIC_DIR = path.resolve(import.meta.dirname, "..", "client", "public");

async function png(svg: string, size: number, file: string) {
  await sharp(Buffer.from(svg), { density: 384 }).resize(size, size).png({ compressionLevel: 9 }).toFile(path.join(PUBLIC_DIR, file));
}

function ogImageSvg(): string {
  const mark = markSvg({ size: 168 }).replace("<svg ", '<svg x="96" y="152" ');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <radialGradient id="glow" cx="0.92" cy="0.05" r="0.75">
      <stop offset="0" stop-color="${BRAND_ACCENT}" stop-opacity="0.20"/>
      <stop offset="1" stop-color="${BRAND_ACCENT}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1200" height="630" fill="${BRAND_NAVY}"/>
  <rect width="1200" height="630" fill="url(#glow)"/>
  ${mark}
  <text x="300" y="232" font-family="Inter, 'DejaVu Sans', sans-serif" font-size="92" font-weight="700" fill="#FFFFFF" letter-spacing="-2">CoachOS <tspan fill="${BRAND_ACCENT}">AI</tspan></text>
  <text x="302" y="300" font-family="Inter, 'DejaVu Sans', sans-serif" font-size="40" font-weight="500" fill="#D6DBE6">${BRAND_TAGLINE}</text>
  <rect x="96" y="420" width="72" height="6" rx="3" fill="${BRAND_ACCENT}"/>
  <text x="96" y="490" font-family="Inter, 'DejaVu Sans', sans-serif" font-size="30" font-weight="500" fill="#B4BBCB">Programs, check-ins and client progress for fitness coaches.</text>
</svg>`;
}

async function main() {
  await writeFile(path.join(PUBLIC_DIR, "favicon.svg"), `${markSvg({ size: 64 })}\n`);
  await png(markSvg({ size: 512 }), 512, "logo.png");
  // iOS rounds home-screen icons itself and shows transparent corners as black: square tile, a little more margin.
  await png(markSvg({ size: 180, radius: 0, inset: 5 }), 180, "apple-touch-icon.png");
  await sharp(Buffer.from(ogImageSvg())).png({ compressionLevel: 9 }).toFile(path.join(PUBLIC_DIR, "og-image.png"));
  console.log("[Brand] Wrote favicon.svg, logo.png, apple-touch-icon.png and og-image.png to client/public");
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
