import { describe, expect, it } from "vitest";
import type { ClientSummary } from "@shared/coach";
import { needsAttentionToday } from "./attention";

let nextId = 1;
const client = (over: Partial<ClientSummary>): ClientSummary => ({
  id: nextId++, name: "Client", email: null, whatsappNumber: null, goal: "G", experienceLevel: "Beginner", daysPerWeek: 3,
  status: "on_track", statusReason: "Checked in today", focusLift: "Squat", currentWeightKg: 0,
  lastCheckInAt: new Date().toISOString(), daysSinceCheckIn: 0, weeklyAdherence: 100, awaitingFirstCheckIn: false,
  missedCheckIns: 0, unreadCheckIns: 0, unreadFlaggedCheckIns: 0, dropOffSignals: [], lastCheckInFlag: "ok", isSample: false,
  checkInToken: "token", ...over,
});

describe("Needs attention today", () => {
  it("leaves out clients who are on track", () => {
    expect(needsAttentionToday([client({}), client({ awaitingFirstCheckIn: true, daysSinceCheckIn: null, lastCheckInAt: null })])).toEqual([]);
  });

  it("gives one action per client, most urgent first", () => {
    const quietAtRisk = client({ name: "Quiet", status: "at_risk", statusReason: "Gone quiet — no check-in for 12 days", daysSinceCheckIn: 12 });
    const neverChecked = client({ name: "New", status: "needs_attention", statusReason: "No first check-in yet (added 6 days ago)", awaitingFirstCheckIn: true, daysSinceCheckIn: null, lastCheckInAt: null });
    const flagged = client({ name: "Flagged", status: "needs_attention", statusReason: "Latest check-in was flagged", unreadFlaggedCheckIns: 1, unreadCheckIns: 1 });
    const behind = client({ name: "Behind", status: "needs_attention", statusReason: "Only 33% of sessions completed", daysSinceCheckIn: 2 });

    const list = needsAttentionToday([behind, neverChecked, quietAtRisk, flagged]);
    expect(list.map(item => [item.client.name, item.action])).toEqual([
      ["Flagged", "read"],
      ["Quiet", "nudge"],
      ["New", "nudge"],
      ["Behind", "review"],
    ]);
    expect(list[0].reason).toBe("Flagged check-in, not read yet");
    expect(list[1].reason).toMatch(/12 days/);
  });

  it("puts a flagged unread check-in first even for a client who is otherwise on track", () => {
    const list = needsAttentionToday([client({ name: "Ok but flagged", unreadFlaggedCheckIns: 2 })]);
    expect(list).toHaveLength(1);
    expect(list[0].reason).toBe("2 flagged check-ins, not read yet");
  });
});
