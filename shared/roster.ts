/**
 * Search and sort for the client list (Clients page). Pure, so it's tested on
 * the server side and used in the browser.
 */
import type { ClientSummary } from "./coach";

export type SortKey = "status" | "name" | "lastCheckIn" | "adherence";

export const SORT_LABEL: Record<SortKey, string> = {
  status: "Status (most urgent first)",
  name: "Name (A–Z)",
  lastCheckIn: "Last check-in (quietest first)",
  adherence: "Adherence (lowest first)",
};

const STATUS_ORDER: Record<ClientSummary["status"], number> = { at_risk: 0, needs_attention: 1, on_track: 2 };

/** The roster filtered by the search box and sorted by the chosen column. */
export function sortClients(clients: ClientSummary[], sort: SortKey, search: string): ClientSummary[] {
  const term = search.trim().toLowerCase();
  const found = term
    ? clients.filter(client => [client.name, client.goal, client.statusReason].some(text => text.toLowerCase().includes(term)))
    : clients;
  const byName = (a: ClientSummary, b: ClientSummary) => a.name.localeCompare(b.name);
  const quiet = (client: ClientSummary) => (client.lastCheckInAt ? new Date(client.lastCheckInAt).getTime() : 0);
  const compare: Record<SortKey, (a: ClientSummary, b: ClientSummary) => number> = {
    status: (a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || byName(a, b),
    name: byName,
    lastCheckIn: (a, b) => quiet(a) - quiet(b) || byName(a, b),
    adherence: (a, b) => a.weeklyAdherence - b.weeklyAdherence || byName(a, b),
  };
  return [...found].sort(compare[sort]);
}

