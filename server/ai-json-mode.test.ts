import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

process.env.APP_SESSION_SECRET = "test-session-secret-that-is-at-least-64-characters-long-for-tests-123456";

vi.mock("./db", async importOriginal => ({
  ...(await importOriginal<typeof import("./db")>()),
  recordAiUsage: vi.fn(async () => undefined),
}));

const { generateProgramDraft } = await import("./ai");

const realFetch = globalThis.fetch;
const input = {
  clientName: "Sam Example",
  goal: "Build strength",
  experienceLevel: "Beginner",
  daysPerWeek: 1,
  equipment: "Full gym",
  injuriesNotes: "",
  focusLift: "Squat",
};
const program = {
  title: "Strength",
  summary: "One day.",
  coachNotes: "Progress slowly.",
  days: [{ day: "Day 1", focus: "Full body", exercises: [{ name: "Squat", sets: 3, reps: "5", notes: "—" }] }],
};
const reply = (content: string) =>
  new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });
const bodyOf = (call: unknown[]) => JSON.parse((call[1] as RequestInit).body as string);

beforeEach(() => {
  process.env.GEMINI_API_KEY = "test-key-not-real";
});
afterEach(() => {
  globalThis.fetch = realFetch;
  delete process.env.GEMINI_API_KEY;
});

describe("AI JSON requests", () => {
  it("uses JSON mode (not the slow strict schema mode) and describes the shape in the prompt", async () => {
    const fetchMock = vi.fn(async () => reply(JSON.stringify(program)));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const result = await generateProgramDraft(input);

    expect(result.days[0].exercises[0].name).toBe("Squat");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = bodyOf(fetchMock.mock.calls[0]);
    expect(body.response_format).toEqual({ type: "json_object" });
    const prompt = body.messages.map((m: { content: string }) => m.content).join("\n");
    for (const key of ["title", "summary", "coachNotes", "days", "exercises", "sets", "reps"]) {
      expect(prompt).toContain(`"${key}"`);
    }
  });

  it("retries without response_format, still describing the shape, when the first reply has the wrong shape", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(reply(JSON.stringify({ client: "S.E.", day_1: [{ exercise: "Squat" }] })))
      .mockResolvedValueOnce(reply(JSON.stringify(program)));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const result = await generateProgramDraft(input);

    expect(result.title).toBe("Strength");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const retry = bodyOf(fetchMock.mock.calls[1]);
    expect(retry.response_format).toBeUndefined();
    expect(retry.messages.at(-1).content).toContain('"exercises"');
  });
});
