/**
 * Security headers for every response. In production the Content Security
 * Policy lists exactly what CoachOS loads, so a browser refuses anything
 * else, including any script someone managed to inject:
 * - scripts and API calls: only this site;
 * - styles: this site, Google Fonts, and inline styles (the toast and chart
 *   libraries add small style blocks);
 * - fonts: Google Fonts; images: this site, data/blob previews, and https
 *   (signed photo links from the private photo bucket);
 * - no plugins, no other site may frame CoachOS, forms only post here.
 * Development keeps only the framing rule (Vite's live reload needs more).
 */
export function contentSecurityPolicy(production: boolean): string {
  if (!production) return "frame-ancestors 'none'";
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data: blob: https:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "upgrade-insecure-requests",
  ].join("; ");
}

export function securityHeaders(production: boolean): Record<string, string> {
  const headers: Record<string, string> = {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    // Never let another site show CoachOS inside a frame (clickjacking).
    "X-Frame-Options": "DENY",
    "Content-Security-Policy": contentSecurityPolicy(production),
    "Cross-Origin-Opener-Policy": "same-origin",
  };
  if (production) headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains";
  return headers;
}
