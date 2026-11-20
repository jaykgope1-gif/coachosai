import { ACTIVITY_KEEP_DAYS, describeDevice, type ActivityEvent } from "@shared/activity";
import * as db from "./db";
import { requestIp } from "./limits";

type RequestLike = Parameters<typeof requestIp>[0];

/**
 * Adds a line to the security log. Never throws and never delays the action:
 * a logging failure must not stop someone logging in.
 */
export function recordActivity(req: RequestLike | null, event: ActivityEvent, coachId: number | null, detail = ""): void {
  const userAgent = req?.headers?.["user-agent"];
  void db
    .insertActivity({
      coachId,
      event,
      ip: req ? requestIp(req).slice(0, 64) : null,
      device: req ? describeDevice(typeof userAgent === "string" ? userAgent : null) : null,
      detail,
    })
    .catch(error => console.warn("[Activity] Could not record:", event, error instanceof Error ? error.message.slice(0, 120) : String(error)));
}

/** Deletes entries older than 90 days: at startup, then every 6 hours. */
export function startActivityPruning(): void {
  const prune = () =>
    db
      .pruneActivity(new Date(Date.now() - ACTIVITY_KEEP_DAYS * 24 * 60 * 60 * 1000))
      .catch(error => console.warn("[Activity] Could not prune:", error instanceof Error ? error.message.slice(0, 120) : String(error)));
  void prune();
  setInterval(prune, 6 * 60 * 60 * 1000).unref();
}
