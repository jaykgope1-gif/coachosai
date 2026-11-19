import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { BRAND_LIME, BRAND_NAVY, MARK_PATHS, markSvg } from "@shared/brand";

const publicDir = path.resolve(import.meta.dirname, "..", "client", "public");

describe("brand mark", () => {
  it("draws the rising check in the brand colours", () => {
    const svg = markSvg();
    expect(svg).toContain(`fill="${BRAND_LIME}"`);
    expect(svg).toContain(`stroke="${BRAND_NAVY}"`);
    for (const d of MARK_PATHS) expect(svg).toContain(`d="${d}"`);
  });

  it("can drop the rounded corners and add margin for Apple's home-screen icon", () => {
    const svg = markSvg({ size: 180, radius: 0, inset: 5 });
    expect(svg).toContain('rx="0"');
    expect(svg).toContain('width="180"');
    expect(svg).toContain("translate(5 5)");
  });

  it("keeps favicon.svg in sync with shared/brand.ts (run pnpm brand:assets after changing the mark)", () => {
    expect(readFileSync(path.join(publicDir, "favicon.svg"), "utf8").trim()).toBe(markSvg({ size: 64 }));
  });

  it("ships every icon and the social preview that index.html points to", () => {
    const html = readFileSync(path.resolve(publicDir, "..", "index.html"), "utf8");
    for (const file of ["favicon.svg", "logo.png", "apple-touch-icon.png", "og-image.png"]) {
      expect(html).toContain(`/${file}`);
      expect(readFileSync(path.join(publicDir, file)).length).toBeGreaterThan(100);
    }
    for (const tag of ['property="og:title"', 'property="og:description"', 'property="og:image"', 'name="twitter:card"']) {
      expect(html).toContain(tag);
    }
    expect(html).not.toContain("maximum-scale");
  });
});
