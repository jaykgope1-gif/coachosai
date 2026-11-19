import { describe, expect, it } from "vitest";
import { contentSecurityPolicy, securityHeaders } from "./_core/securityHeaders";

describe("security headers", () => {
  it("only lets this site run scripts and make API calls in production", () => {
    const csp = contentSecurityPolicy(true);
    expect(csp).toContain("script-src 'self'");
    expect(csp).not.toMatch(/script-src[^;]*(unsafe-inline|unsafe-eval|\*)/);
    expect(csp).toContain("connect-src 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("https://fonts.gstatic.com");
  });

  it("keeps HSTS and the full policy to production; development only blocks framing", () => {
    expect(securityHeaders(true)["Strict-Transport-Security"]).toMatch(/max-age=31536000/);
    expect(securityHeaders(false)["Strict-Transport-Security"]).toBeUndefined();
    expect(securityHeaders(false)["Content-Security-Policy"]).toBe("frame-ancestors 'none'");
    for (const production of [true, false]) {
      expect(securityHeaders(production)["X-Frame-Options"]).toBe("DENY");
      expect(securityHeaders(production)["X-Content-Type-Options"]).toBe("nosniff");
    }
  });
});
