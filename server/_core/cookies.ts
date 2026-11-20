import type { CookieOptions, Request } from "express";
import { DEVICE_TTL_MS, SESSION_TTL_MS } from "@shared/const";

/**
 * The login cookie is `SameSite=Lax`: browsers don't send it with requests
 * that other websites start in the background (forms, scripts, images), so a
 * hostile page can't act as a logged-in coach. CoachOS refuses to be framed
 * (X-Frame-Options: DENY), so it never needs a cross-site cookie.
 *
 * It is `Secure` on HTTPS and everywhere except plain local development
 * (http://localhost), where a Secure cookie would be dropped by the browser.
 */
export function getSessionCookieOptions(req: Request): CookieOptions {
  const forwardedProto = req.headers["x-forwarded-proto"];
  const isPublicHttps = Array.isArray(forwardedProto)
    ? forwardedProto.includes("https")
    : forwardedProto === "https";
  const isLocalHost = req.hostname === "localhost" || req.hostname === "127.0.0.1";

  return {
    httpOnly: true,
    path: "/",
    sameSite: "lax",
    secure: isPublicHttps || !isLocalHost,
    maxAge: SESSION_TTL_MS,
  };
}

/** The known-device pass lasts 180 days, with the same protections as the login cookie. */
export function getDeviceCookieOptions(req: Request): CookieOptions {
  return { ...getSessionCookieOptions(req), maxAge: DEVICE_TTL_MS };
}
