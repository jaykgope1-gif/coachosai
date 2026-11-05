import type { TRPCError } from "@trpc/server";

/**
 * Database errors quote the values sent with the failed query (client links,
 * emails, session ids, check-in answers). These are replaced before anything
 * reaches a log or an alert; the query itself is kept for debugging.
 */
const QUERY_VALUES = /params:[^\r\n]*/gi;
export function redactLogText(text: string): string {
  return text.replace(QUERY_VALUES, "params: [hidden]");
}

export function errorMessage(error: unknown): string {
  return redactLogText(error instanceof Error ? error.message : String(error));
}

function redactArg(arg: unknown): unknown {
  if (typeof arg === "string") return redactLogText(arg);
  if (arg instanceof Error) {
    const copy = new Error(redactLogText(arg.message));
    copy.name = arg.name;
    copy.stack = arg.stack ? redactLogText(arg.stack) : undefined;
    return copy;
  }
  return arg;
}

let redactionInstalled = false;
/**
 * Makes every server log line go through redactLogText, so no code path
 * (including libraries) can write database values into the logs.
 */
export function installLogRedaction(): void {
  if (redactionInstalled) return;
  redactionInstalled = true;
  for (const level of ["log", "info", "warn", "error"] as const) {
    const original = console[level].bind(console);
    console[level] = (...args: unknown[]) => original(...args.map(redactArg));
  }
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
  console.error(
    "[Error] API call failed",
    JSON.stringify({ path: path ?? "unknown", type, code: error.code, message: redactLogText(error.message) }),
    redactLogText((error.cause instanceof Error ? error.cause.stack : error.stack) ?? "")
  );
  void sendAlert(`${path ?? "unknown"}:${error.code}`, `${path ?? "a request"} failed (${error.code}): ${alertSafe(error.message)}`);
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
