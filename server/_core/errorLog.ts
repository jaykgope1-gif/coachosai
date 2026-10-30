import type { TRPCError } from "@trpc/server";

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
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

/**
 * Logs unexpected tRPC failures (bugs, database outages, AI failures).
 * Request inputs are never logged: they can hold passwords and client health details.
 */
export function logTrpcError({ error, path, type }: { error: TRPCError; path?: string; type: string }): boolean {
  if (EXPECTED_TRPC_CODES.has(error.code)) return false;
  console.error(
    "[Error] API call failed",
    JSON.stringify({ path: path ?? "unknown", type, code: error.code, message: error.message }),
    error.cause instanceof Error ? error.cause.stack : error.stack
  );
  return true;
}
