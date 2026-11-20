import { describe, expect, it } from "vitest";
import { activityStatus, formatSurveyMessage, parseSurveyMessage } from "./beta";

const now = new Date("2026-11-20T10:00:00Z");
const daysAgo = (days: number) => new Date(now.getTime() - days * 24 * 60 * 60 * 1000);

describe("beta activity status", () => {
  it("not started until a real client has checked in", () => {
    expect(activityStatus({ lastSignedIn: daysAgo(0), clients: 0, checkInsTotal: 0, checkInsLast7: 0, programsLast7: 0 }, now)).toEqual({ status: "not_started", reason: "No clients added yet" });
    expect(activityStatus({ lastSignedIn: daysAgo(1), clients: 3, checkInsTotal: 0, checkInsLast7: 0, programsLast7: 2 }, now).status).toBe("not_started");
  });
  it("active when they logged in this week and check-ins or programs happened", () => {
    expect(activityStatus({ lastSignedIn: daysAgo(2), clients: 5, checkInsTotal: 12, checkInsLast7: 3, programsLast7: 0 }, now).status).toBe("active");
    expect(activityStatus({ lastSignedIn: daysAgo(6), clients: 5, checkInsTotal: 12, checkInsLast7: 0, programsLast7: 1 }, now).status).toBe("active");
  });
  it("slowing down when away for over a week, or quiet this week", () => {
    expect(activityStatus({ lastSignedIn: daysAgo(10), clients: 5, checkInsTotal: 12, checkInsLast7: 4, programsLast7: 0 }, now)).toEqual({ status: "slowing", reason: "Hasn't logged in for 10 days" });
    expect(activityStatus({ lastSignedIn: daysAgo(1), clients: 5, checkInsTotal: 12, checkInsLast7: 0, programsLast7: 0 }, now).reason).toMatch(/no check-ins or programs/);
  });
});

describe("pricing survey answers", () => {
  it("round-trip through the readable feedback message", () => {
    const answer = { disappointment: "Very disappointed", wouldPay: "Maybe", whatWouldMakeItYes: "Invoicing built in" } as const;
    const message = formatSurveyMessage(answer);
    expect(message).toContain("Would pay R299 a month: Maybe");
    expect(parseSurveyMessage(message)).toEqual(answer);
    expect(parseSurveyMessage(formatSurveyMessage({ ...answer, whatWouldMakeItYes: "  " }))?.whatWouldMakeItYes).toBe("");
  });
  it("ignores ordinary feedback", () => expect(parseSurveyMessage("The dashboard is great")).toBeNull());
});
