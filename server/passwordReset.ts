import { createHash, randomBytes } from "node:crypto";
import type { Request } from "express";
import { ENV } from "./_core/env";

/**
 * "Forgot password?" by email, sent through Resend (resend.com).
 *
 * Settings: RESEND_API_KEY and EMAIL_FROM (a sender on a domain verified at
 * Resend, e.g. "CoachOS <hello@yourdomain.com>"), plus APP_URL in production
 * (e.g. "https://app.yourdomain.com"). Links are built from APP_URL, never from
 * the request's Host header, which an attacker could forge to receive the
 * token. Without these settings the link is hidden and the founder reset in
 * Admin -> Coaches is the way back in.
 */

export const RESET_TOKEN_TTL_MS = 30 * 60 * 1000;
const RESEND_ENDPOINT = "https://api.resend.com/emails";

function appUrl(): string {
  return (process.env.APP_URL ?? "").trim().replace(/\/+$/, "");
}

/** True when reset emails can be sent (and so the "Forgot password?" link is shown). */
export function emailResetConfigured(): boolean {
  const keys = Boolean(process.env.RESEND_API_KEY?.trim() && process.env.EMAIL_FROM?.trim());
  return keys && (Boolean(appUrl()) || !ENV.isProduction);
}

/** Where links in emails point. Production uses APP_URL only; local development may use the request. */
export function resetLinkBase(req: Pick<Request, "protocol" | "get">): string | null {
  if (appUrl()) return appUrl();
  if (ENV.isProduction) return null;
  const host = req.get("host");
  return host ? `${req.protocol}://${host}` : null;
}

export function newResetToken(): { token: string; tokenHash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: hashResetToken(token) };
}

export function hashResetToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function resetEmail(link: string): { subject: string; text: string; html: string } {
  const text = [
    "Someone (hopefully you) asked to reset the password for your CoachOS AI account.",
    "",
    `Choose a new password here: ${link}`,
    "",
    "The link works once and expires in 30 minutes.",
    "If you didn't ask for this, you can ignore this email: your password stays the same.",
  ].join("\n");
  const html = `<p>Someone (hopefully you) asked to reset the password for your CoachOS AI account.</p>
<p><a href="${link}">Choose a new password</a></p>
<p>The link works once and expires in 30 minutes.<br>If you didn't ask for this, you can ignore this email: your password stays the same.</p>`;
  return { subject: "Reset your CoachOS AI password", text, html };
}

/** Sends the email through Resend. Never throws: failures are logged without the address. */
export async function sendResetEmail(to: string, link: string): Promise<boolean> {
  const { subject, text, html } = resetEmail(link);
  try {
    const response = await fetch(RESEND_ENDPOINT, {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [to], subject, text, html }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      const detail = (await response.text().catch(() => "")).slice(0, 200);
      console.error("[Email] Reset email not sent", JSON.stringify({ status: response.status, detail }));
      return false;
    }
    return true;
  } catch (error) {
    console.error("[Email] Reset email not sent", JSON.stringify({ error: error instanceof Error ? error.message : String(error) }));
    return false;
  }
}
