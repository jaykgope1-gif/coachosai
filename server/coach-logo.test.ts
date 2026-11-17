import { beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";

process.env.APP_SESSION_SECRET = "test-session-secret-that-is-at-least-64-characters-long-for-tests-123456";

vi.mock("./db", async importOriginal => ({
  ...(await importOriginal<typeof import("./db")>()),
  getCoachLogo: vi.fn(async () => null),
  saveCoachLogo: vi.fn(async () => undefined),
  deleteCoachLogo: vi.fn(async () => undefined),
  getClientByToken: vi.fn(),
  getCoachName: vi.fn(async () => "Jordan"),
  getCheckInQuestions: vi.fn(async () => ({ questions: (await import("@shared/checkInForm")).DEFAULT_QUESTIONS, isDefault: true })),
}));

const db = await import("./db");
const { appRouter } = await import("./routers");
const { cleanLogo } = await import("./coachLogo");
const { resetLimitsForTests } = await import("./limits");

const png = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 4, background: { r: 198, g: 255, b: 61, alpha: 1 } } })
    .png()
    .withMetadata({ exif: { IFD0: { Copyright: "secret-gps-and-camera" } } })
    .toBuffer();
const coach = { id: 7, email: "c@example.com", name: "Coach", isAdmin: false, isDemo: false, sessionsValidAfter: null, passwordHash: "x" };
const asCoach = () => appRouter.createCaller({ req: { headers: {}, ip: "203.0.113.9", socket: {} } as never, res: {} as never, coach: coach as never });

describe("cleaning a logo", () => {
  it("re-saves it as a small WebP with no metadata", async () => {
    const { image, width, height } = await cleanLogo(await png(1200, 600));
    const meta = await sharp(image).metadata();
    expect(meta.format).toBe("webp");
    expect([width, height]).toEqual([256, 128]);
    expect(meta.exif).toBeUndefined();
    expect(image.toString("latin1")).not.toContain("secret-gps-and-camera");
  });

  it("keeps small logos small and refuses anything that isn't a PNG, JPEG or WebP image", async () => {
    expect((await cleanLogo(await png(64, 64))).width).toBe(64);
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><script>alert(1)</script></svg>');
    await expect(cleanLogo(svg)).rejects.toThrow(/PNG, JPEG or WebP/);
    const gif = await sharp({ create: { width: 10, height: 10, channels: 3, background: "red" } }).gif().toBuffer();
    await expect(cleanLogo(gif)).rejects.toThrow(/PNG, JPEG or WebP/);
    await expect(cleanLogo(Buffer.from("not an image"))).rejects.toThrow(/isn't an image/);
    await expect(cleanLogo(Buffer.alloc(0))).rejects.toThrow(/empty/);
    await expect(cleanLogo(Buffer.alloc(501 * 1024, 1))).rejects.toThrow(/500 KB/);
  });
});

describe("logo routes", () => {
  beforeEach(() => {
    resetLimitsForTests();
    vi.mocked(db.saveCoachLogo).mockClear();
  });

  it("saves the cleaned logo to the signed-in coach only, and returns it", async () => {
    const result = await asCoach().account.uploadLogo({ dataBase64: (await png(300, 300)).toString("base64") });
    expect(result.logo).toMatch(/^data:image\/webp;base64,/);
    const [coachId, image] = vi.mocked(db.saveCoachLogo).mock.calls[0];
    expect(coachId).toBe(7);
    expect((await sharp(image).metadata()).width).toBe(256);
  });

  it("explains a rejected file, limits uploads to 10 an hour, and needs a login", async () => {
    await expect(asCoach().account.uploadLogo({ dataBase64: Buffer.from("<svg/>").toString("base64") })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    for (let i = 0; i < 9; i++) await asCoach().account.uploadLogo({ dataBase64: (await png(20, 20)).toString("base64") });
    await expect(asCoach().account.uploadLogo({ dataBase64: (await png(20, 20)).toString("base64") })).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
    const anonymous = appRouter.createCaller({ req: { headers: {}, socket: {} } as never, res: {} as never, coach: null });
    await expect(anonymous.account.uploadLogo({ dataBase64: "aGk=" })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("the client's check-in page shows their own coach's logo", async () => {
    vi.mocked(db.getClientByToken).mockResolvedValue({ id: 3, coachId: 42, name: "Sam Taylor", goal: "Strength", daysPerWeek: 3 } as never);
    vi.mocked(db.getCoachLogo).mockImplementation(async coachId => (coachId === 42 ? Buffer.from("logo-of-42") : Buffer.from("someone-else")));
    const page = await appRouter.createCaller({ req: { headers: {}, ip: "203.0.113.60", socket: {} } as never, res: {} as never, coach: null }).checkIns.form({ token: "token-abcdefgh" });
    expect(page.coachLogo).toBe(`data:image/webp;base64,${Buffer.from("logo-of-42").toString("base64")}`);
    expect(db.getCoachLogo).toHaveBeenCalledWith(42);
  });
});
