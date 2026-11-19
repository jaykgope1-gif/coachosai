import type { ClientSummary } from "@shared/coach";

/** What the coach should do about one client today: exactly one action each. */
export type AttentionAction =
  /** Unread flagged check-in: read it in Check-ins. */
  | "read"
  /** Gone quiet or never checked in: copy their check-in link and send it again. */
  | "nudge"
  /** Flagged or falling behind for another reason: open their profile. */
  | "review";

export type AttentionItem = {
  client: ClientSummary;
  action: AttentionAction;
  /** One line on why, in plain words. */
  reason: string;
};

/** A client counts as quiet after this many days without a check-in (same as the status rules). */
const QUIET_AFTER_DAYS = 5;

function isQuiet(client: ClientSummary): boolean {
  return client.status !== "on_track" && (client.awaitingFirstCheckIn || (client.daysSinceCheckIn ?? 0) >= QUIET_AFTER_DAYS);
}

/**
 * The "Needs attention today" list, most urgent first, one row per client:
 * 1. unread flagged check-ins (the client has told the coach something),
 * 2. clients who have gone quiet or never checked in (nudge them),
 * 3. anyone else flagged at risk or needing attention (review them).
 * At-risk clients come before needs-attention ones within each group.
 */
export function needsAttentionToday(clients: ClientSummary[]): AttentionItem[] {
  const items: AttentionItem[] = [];
  for (const client of clients) {
    if (client.unreadFlaggedCheckIns > 0) {
      const count = client.unreadFlaggedCheckIns;
      items.push({ client, action: "read", reason: count === 1 ? "Flagged check-in, not read yet" : `${count} flagged check-ins, not read yet` });
    } else if (isQuiet(client)) {
      items.push({ client, action: "nudge", reason: client.statusReason });
    } else if (client.status !== "on_track") {
      items.push({ client, action: "review", reason: client.statusReason });
    }
  }
  const group: Record<AttentionAction, number> = { read: 0, nudge: 1, review: 2 };
  const urgency = (item: AttentionItem) => (item.client.status === "at_risk" ? 0 : item.client.status === "needs_attention" ? 1 : 2);
  return items.sort(
    (a, b) =>
      group[a.action] - group[b.action] ||
      urgency(a) - urgency(b) ||
      (b.client.daysSinceCheckIn ?? Infinity) - (a.client.daysSinceCheckIn ?? Infinity) ||
      a.client.name.localeCompare(b.client.name)
  );
}

export const ATTENTION_ACTION_LABEL: Record<AttentionAction, string> = {
  read: "Read check-in",
  nudge: "Copy check-in link",
  review: "Open profile",
};
