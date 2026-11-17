import { describe, expect, it } from "vitest";
import type { ClientSummary } from "@shared/coach";
import { sortClients } from "@shared/roster";

const client = (name: string, status: ClientSummary["status"], lastCheckInAt: string | null, weeklyAdherence: number, goal = "Strength", statusReason = "Checked in 2d ago"): ClientSummary =>
  ({ id: name.length, name, status, lastCheckInAt, weeklyAdherence, goal, statusReason }) as ClientSummary;

const roster = [
  client("Ana", "on_track", "2026-11-16T09:00:00Z", 100),
  client("Ben", "at_risk", null, 40, "Fat loss", "Never submitted a check-in"),
  client("Cal", "needs_attention", "2026-11-05T09:00:00Z", 75, "Strength", "No check-in for 12 days"),
  client("Dee", "at_risk", "2026-11-01T09:00:00Z", 60),
];
const names = (list: ClientSummary[]) => list.map(item => item.name);

describe("client list search and sort", () => {
  it("sorts by status (most urgent first, then name), name, quietest check-in, lowest adherence", () => {
    expect(names(sortClients(roster, "status", ""))).toEqual(["Ben", "Dee", "Cal", "Ana"]);
    expect(names(sortClients(roster, "name", ""))).toEqual(["Ana", "Ben", "Cal", "Dee"]);
    expect(names(sortClients(roster, "lastCheckIn", ""))).toEqual(["Ben", "Dee", "Cal", "Ana"]);
    expect(names(sortClients(roster, "adherence", ""))).toEqual(["Ben", "Dee", "Cal", "Ana"]);
  });

  it("searches names, goals and status reasons, ignoring case and spaces", () => {
    expect(names(sortClients(roster, "name", "  cAL "))).toEqual(["Cal"]);
    expect(names(sortClients(roster, "name", "fat"))).toEqual(["Ben"]);
    expect(names(sortClients(roster, "name", "12 days"))).toEqual(["Cal"]);
    expect(sortClients(roster, "name", "zzz")).toEqual([]);
  });

  it("never changes the list it was given", () => {
    const copy = [...roster];
    sortClients(roster, "adherence", "");
    expect(roster).toEqual(copy);
  });
});
