import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { BRAND_ACCENT, BRAND_NAVY, MARK_PATHS, markSvg } from "@shared/brand";

const publicDir = path.resolve(import.meta.dirname, "..", "client", "public");

describe("brand mark", () => {
  it("draws the rising check in the brand colours", () => {
    const svg = markSvg();
    expect(svg).toContain(`fill="${BRAND_ACCENT}"`);
    expect(svg).toContain(`stroke="${BRAND_NAVY}"`);
    for (const d of MARK_PATHS) expect(svg).toContain(`d="${d}"`);
  });

  it("uses the same accent colour as the app's stylesheet", () => {
    const css = readFileSync(path.resolve(publicDir, "..", "src", "index.css"), "utf8");
    expect(css.toLowerCase()).toContain(`--brand-lime: ${BRAND_ACCENT.toLowerCase()};`);
    // Every other accent use goes through the token, so nothing is left over from the old lime.
    expect(css).not.toMatch(/c6ff3d|198,\s*255,\s*61/i);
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
