import type { CookieOptions, Request } from "express";
import { SESSION_TTL_MS } from "@shared/const";

/**
 * Preview is public HTTPS inside a cross-site iframe even when the upstream
 * request reaches this server over plain HTTP, so the cookie must be
 * `SameSite=None; Secure` and must not be derived from `req.secure`/NODE_ENV.
 */
export function getSessionCookieOptions(req: Request): CookieOptions {
  const forwardedProto = req.headers["x-forwarded-proto"];
  const isPublicHttps = Array.isArray(forwardedProto)
    ? forwardedProto.includes("https")
    : forwardedProto === "https";
  const isLocalHost = req.hostname === "localhost" || req.hostname === "127.0.0.1";
  const secure = isPublicHttps || !isLocalHost;

  return {
    httpOnly: true,
    path: "/",
    // Browsers reject `SameSite=None` without `Secure`, so plain local HTTP
    // falls back to Lax (same-site only, which is all localhost needs).
    sameSite: secure ? "none" : "lax",
    // Preview/published HTTPS stays Secure even when the upstream app server
    // receives proxied HTTP. Plain local HTTP must be allowed to retain the
    // cookie, otherwise browser login immediately falls back to /login.
    secure,
    maxAge: SESSION_TTL_MS,
  };
}
