import { describe, expect, it } from "vitest";
import { EMPTY_WEEK, estimateMinutesSaved, formatMinutes, programsFromDrafts } from "./weeklyValue";

describe("time saved estimate", () => {
  it("counts 4 minutes per summarised check-in and 30 per program saved from an AI draft", () => {
    expect(estimateMinutesSaved({ summarised: 10, aiProgramDrafts: 2, programsSaved: 2 })).toBe(100);
  });
  it("doesn't count re-saving the same draft, or a draft that was never saved", () => {
    expect(programsFromDrafts({ aiProgramDrafts: 1, programsSaved: 4 })).toBe(1);
    expect(programsFromDrafts({ aiProgramDrafts: 3, programsSaved: 0 })).toBe(0);
  });
  it("is zero for an empty week", () => expect(estimateMinutesSaved(EMPTY_WEEK)).toBe(0));
});

describe("formatMinutes", () => {
  it.each([
    [0, "0 min"],
    [2, "about 5 min"],
    [43, "about 45 min"],
    [60, "about 1 h"],
    [130, "about 2 h 10 min"],
  ])("%i -> %s", (minutes, text) => expect(formatMinutes(minutes)).toBe(text));
});
