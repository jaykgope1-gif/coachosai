import type { TRPCError } from "@trpc/server";

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Hides the data inside database errors before they're logged. Drizzle's
 * "Failed query: … params: …" repeats the query's values (a client's name,
 * notes, injury details), and MySQL's "Duplicate entry 'x' for key" repeats
 * the clashing value. The SQL itself, the error code and the stack stay, so
 * the log is still useful for fixing the bug. Email addresses and the codes
 * in clients' private links are hidden too. Server logs are kept by the
 * host, so they must not hold client details (POPIA).
 */
export function redactForLog(text: string): string {
  return text
    .replace(/\bparams:[^\n]*/gi, "params: [hidden]")
    .replace(/Duplicate entry '(?:[^'\\]|\\.)*'/gi, "Duplicate entry '[hidden]'")
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "[email hidden]")
    // A client's private link works like a password: never log one.
    .replace(/\/(check-in|log|program)\/[A-Za-z0-9_-]{8,}/g, "/$1/[private link]");
}

/**
 * Expected outcomes (bad input, not logged in, not found, rate limited) are
 * not errors and stay out of the log, so real failures stand out.
 */
const EXPECTED_TRPC_CODES = new Set<TRPCError["code"]>([
  "BAD_REQUEST",
  "UNAUTHORIZED",
  "FORBIDDEN",
  "NOT_FOUND",
  "CONFLICT",
  "TOO_MANY_REQUESTS",
  "PARSE_ERROR",
  "METHOD_NOT_SUPPORTED",
  "UNSUPPORTED_MEDIA_TYPE",
]);

/** At most one alert per kind of failure in this window, so an outage doesn't flood the channel. */
const ALERT_QUIET_MS = 15 * 60 * 1000;
const lastAlertAt = new Map<string, number>();

/**
 * Optional: posts a short note to ALERT_WEBHOOK_URL (a Slack or Discord
 * "incoming webhook") when something unexpected fails. Only the failing
 * call's name, the error code and its message are sent: never request
 * inputs, client details, tokens or passwords. Never throws.
 */
export function sendAlert(key: string, text: string, now = Date.now()): Promise<void> {
  const url = process.env.ALERT_WEBHOOK_URL?.trim();
  if (!url) return Promise.resolve();
  const last = lastAlertAt.get(key);
  if (last !== undefined && now - last < ALERT_QUIET_MS) return Promise.resolve();
  lastAlertAt.set(key, now);
  const body = `CoachOS: ${text}`.slice(0, 900);
  return fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    // "text" is read by Slack, "content" by Discord.
    body: JSON.stringify({ text: body, content: body }),
    signal: AbortSignal.timeout(5000),
  })
    .then(() => undefined)
    .catch(error => console.warn("[Alert] Could not send:", errorMessage(error)));
}

/** Set at startup to count server errors for the "burst of errors" alert (kept here to avoid an import loop). */
let onServerError: (() => void) | undefined;
export function setServerErrorCounter(counter: () => void): void {
  onServerError = counter;
}

export function resetAlertsForTests(): void {
  lastAlertAt.clear();
}

/**
 * Logs unexpected tRPC failures (bugs, database outages, AI failures) and
 * sends an alert when ALERT_WEBHOOK_URL is set.
 * Request inputs are never logged: they can hold passwords and client health details.
 */
export function logTrpcError({ error, path, type }: { error: TRPCError; path?: string; type: string }): boolean {
  if (EXPECTED_TRPC_CODES.has(error.code)) return false;
  const stack = error.cause instanceof Error ? error.cause.stack : error.stack;
  console.error(
    "[Error] API call failed",
    JSON.stringify({ path: path ?? "unknown", type, code: error.code, message: redactForLog(error.message) }),
    redactForLog(stack ?? "")
  );
  void sendAlert(`${path ?? "unknown"}:${error.code}`, `${path ?? "a request"} failed (${error.code}): ${alertSafe(error.message)}`);
  onServerError?.();
  return true;
}

/**
 * Database errors quote the failed query and its values, which can include
 * client details. Alerts keep only the start of the message, without them.
 */
export function alertSafe(message: string): string {
  if (/^Failed query/i.test(message)) return "a database query failed (details in the server log)";
  return message.split(/\bparams:/i)[0].slice(0, 200).trim();
}
