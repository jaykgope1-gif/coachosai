import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import express from "express";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PHOTO_CONSENT_VERSION } from "@shared/coach";

process.env.APP_SESSION_SECRET = "test-session-secret-that-is-at-least-64-characters-long-for-tests-123456";

vi.mock("./db", async importOriginal => ({
  ...(await importOriginal<typeof import("./db")>()),
  getClientByToken: vi.fn(),
  getClientRow: vi.fn(),
  countActivePhotos: vi.fn(),
  countPhotosUploadedToday: vi.fn(),
  insertProgressPhoto: vi.fn(),
  listPhotosForCoach: vi.fn(),
  requestPhotoDeletion: vi.fn(),
  listPhotosAwaitingDeletion: vi.fn(),
  removePhotoRow: vi.fn(),
}));

const db = await import("./db");
const { registerPhotoRoutes } = await import("./photoRoutes");
const { LocalPhotoStorage, setPhotoStorageForTests } = await import("./photoStorage");
const { processPhotoDeletions } = await import("./photoService");
const { appRouter } = await import("./routers");
const { resetLimitsForTests } = await import("./limits");
const { todayIso } = await import("./logs");

const client = { id: 5, coachId: 1, name: "Sam Example" };
const token = "token-abcdefgh";
let root = "";
let baseUrl = "";
let server: ReturnType<express.Express["listen"]>;
let inserted: Array<Record<string, unknown>> = [];

/** Made-up plain-colour image with fake hidden tags. Never a real photo. */
function testImage(format: "jpeg" | "png" | "gif" = "jpeg") {
  return sharp({ create: { width: 120, height: 80, channels: 3, background: "#7bc96f" } })
    .withExif({ IFD0: { Artist: "SECRET-ARTIST-MARKER", ImageDescription: "GPS 33.9249 S" } })
    .toFormat(format)
    .toBuffer();
}

function upload(body: Buffer | string, headers: Record<string, string> = {}, contentType = "image/jpeg") {
  return fetch(`${baseUrl}/api/photos/upload`, {
    method: "POST",
    headers: {
      "Content-Type": contentType,
      "X-Client-Link": token,
      "X-Photo-Date": todayIso(),
      "X-Photo-Pose": "front",
      "X-Photo-Consent": PHOTO_CONSENT_VERSION,
      "X-Photo-Adult": "yes",
      ...headers,
    },
    body,
  });
}

async function storedFiles(): Promise<string[]> {
  try {
    return await readdir(path.join(root, "photos", "5"));
  } catch {
    return [];
  }
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), "coachos-photo-upload-"));
  setPhotoStorageForTests(new LocalPhotoStorage(root));
  const app = express();
  registerPhotoRoutes(app);
  server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  server.close();
  setPhotoStorageForTests(null);
  await rm(root, { recursive: true, force: true });
});

beforeEach(async () => {
  process.env.PHOTOS_ENABLED = "true";
  resetLimitsForTests();
  inserted = [];
  await rm(path.join(root, "photos"), { recursive: true, force: true });
  vi.mocked(db.getClientByToken).mockReset().mockResolvedValue(client as never);
  vi.mocked(db.countActivePhotos).mockReset().mockResolvedValue(0);
  vi.mocked(db.countPhotosUploadedToday).mockReset().mockResolvedValue(0);
  vi.mocked(db.insertProgressPhoto)
    .mockReset()
    .mockImplementation(async row => {
      inserted.push(row as never);
      return inserted.length;
    });
});

describe("client photo upload", () => {
  it("is switched off unless PHOTOS_ENABLED=true", async () => {
    process.env.PHOTOS_ENABLED = "";
    const response = await upload(await testImage());
    expect(response.status).toBe(404);
    expect((await response.json()).error).toMatch(/aren't switched on/);
    expect(await storedFiles()).toEqual([]);
  });

  it("refuses junk before reading the file (photos off, made-up link, wrong type)", async () => {
    const big = Buffer.alloc(9 * 1024 * 1024);
    process.env.PHOTOS_ENABLED = "";
    expect((await upload(big)).status).toBe(404);
    process.env.PHOTOS_ENABLED = "true";
    vi.mocked(db.getClientByToken).mockResolvedValueOnce(undefined);
    expect((await upload(big)).status).toBe(404);
    expect((await upload(big, {}, "text/html")).status).toBe(415);
    expect(await storedFiles()).toEqual([]);
  });

  it("stores a cleaned photo and preview privately, with consent recorded", async () => {
    const response = await upload(await testImage("png"), {}, "image/png");
    expect(response.status).toBe(201);

    const files = await storedFiles();
    expect(files).toHaveLength(2);
    for (const file of files) {
      const data = await readFile(path.join(root, "photos", "5", file));
      expect((await sharp(data).metadata()).format).toBe("jpeg");
      expect((await sharp(data).metadata()).exif).toBeUndefined();
      expect(data.includes("SECRET-ARTIST-MARKER")).toBe(false);
    }
    expect(inserted[0]).toMatchObject({ clientId: 5, pose: "front", consentVersion: PHOTO_CONSENT_VERSION, takenOn: todayIso() });
    expect(String(inserted[0].storageKey)).not.toMatch(/sam|example/i);
  });

  it("requires a front, side or back pose", async () => {
    expect((await upload(await testImage(), { "X-Photo-Pose": "" })).status).toBe(400);
    expect((await upload(await testImage(), { "X-Photo-Pose": "other" })).status).toBe(400);
    expect((await upload(await testImage(), { "X-Photo-Pose": "back" })).status).toBe(201);
  });

  it("requires both consent and 18+ confirmation", async () => {
    expect((await upload(await testImage(), { "X-Photo-Consent": "" })).status).toBe(400);
    const noAge = await upload(await testImage(), { "X-Photo-Adult": "no" });
    expect(noAge.status).toBe(400);
    expect((await noAge.json()).error).toMatch(/18 or older/);
    expect(await storedFiles()).toEqual([]);
  });

  it("refuses revoked links, other types, fake images and oversized files", async () => {
    vi.mocked(db.getClientByToken).mockResolvedValueOnce(undefined);
    expect((await upload(await testImage())).status).toBe(404);

    expect((await upload(await testImage("gif"), {}, "image/gif")).status).toBe(415);
    const fake = await upload("not really a picture", {}, "image/jpeg");
    expect(fake.status).toBe(400);
    expect((await fake.json()).error).toMatch(/isn't a photo/);

    const tooBig = await upload(Buffer.alloc(10 * 1024 * 1024 + 10), {}, "image/jpeg");
    expect(tooBig.status).toBe(413);
    expect((await tooBig.json()).error).toMatch(/10 MB/);
    expect(await storedFiles()).toEqual([]);
  });

  it("enforces the per-client cap, the daily cap and 10 uploads an hour per link", async () => {
    vi.mocked(db.countActivePhotos).mockResolvedValueOnce(100);
    expect((await upload(await testImage())).status).toBe(429);
    vi.mocked(db.countPhotosUploadedToday).mockResolvedValueOnce(20);
    expect((await upload(await testImage())).status).toBe(429);

    resetLimitsForTests();
    const image = await testImage();
    for (let i = 0; i < 10; i++) expect((await upload(image)).status).toBe(201);
    expect((await upload(image)).status).toBe(429);
  });
});

describe("coach photo access", () => {
  const caller = (coach: { id: number } | null) =>
    appRouter.createCaller({ req: { ip: "203.0.113.1", headers: {}, socket: {} } as never, res: {} as never, coach: coach as never });

  it("lists photos with 5-minute signed links that actually serve the image", async () => {
    await upload(await testImage());
    const row = { id: 1, clientId: 5, ...inserted[0], uploadedAt: new Date(), deleteRequestedAt: null };
    vi.mocked(db.getClientRow).mockResolvedValue(client as never);
    vi.mocked(db.listPhotosForCoach).mockResolvedValue([row] as never);

    const result = await caller({ id: 1 }).photos.list({ clientId: 5 });
    expect(result.photos).toHaveLength(1);
    const link = new URL(result.photos[0].url, baseUrl);
    expect(link.searchParams.get("expires")).toBeTruthy();

    const image = await fetch(link);
    expect(image.status).toBe(200);
    expect(image.headers.get("cache-control")).toBe("private, no-store");
    const tampered = new URL(link);
    const sig = link.searchParams.get("sig")!;
    tampered.searchParams.set("sig", (sig[0] === "x" ? "y" : "x") + sig.slice(1)); // always a different signature
    expect((await fetch(tampered)).status).toBe(403);
  });

  it("refuses other coaches and logged-out visitors", async () => {
    vi.mocked(db.getClientRow).mockResolvedValue(undefined);
    await expect(caller({ id: 2 }).photos.list({ clientId: 5 })).rejects.toThrow(/not on your roster/);
    await expect(caller(null).photos.list({ clientId: 5 })).rejects.toThrow(/log in/i);
    vi.mocked(db.requestPhotoDeletion).mockResolvedValue(false);
    await expect(caller({ id: 2 }).photos.delete({ photoId: 1 })).rejects.toThrow(/not on your roster/);
  });

  it("deleting removes the stored files and then the row; failures stay queued for retry", async () => {
    await upload(await testImage());
    const row = { id: 1, ...inserted[0], uploadedAt: new Date(), deleteRequestedAt: new Date() };
    vi.mocked(db.listPhotosAwaitingDeletion).mockResolvedValue([row] as never);
    vi.mocked(db.removePhotoRow).mockReset().mockResolvedValue(undefined);
    expect(await storedFiles()).toHaveLength(2);

    expect(await processPhotoDeletions()).toEqual({ removed: 1, failed: 0 });
    expect(await storedFiles()).toEqual([]);
    expect(db.removePhotoRow).toHaveBeenCalledWith(1);

    const broken = { ...row, id: 2, storageKey: "../escape.jpg" };
    vi.mocked(db.listPhotosAwaitingDeletion).mockResolvedValue([broken] as never);
    vi.mocked(db.removePhotoRow).mockClear();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await processPhotoDeletions()).toEqual({ removed: 0, failed: 1 });
    expect(db.removePhotoRow).not.toHaveBeenCalled();
    expect(warn.mock.calls.join(" ")).not.toMatch(/escape|photos\//);
    warn.mockRestore();
  });
});

describe("photos and AI stay apart", () => {
  it("no AI code can reach photo code, and photo code never imports AI", async () => {
    const read = (file: string) => readFile(path.join(__dirname, file), "utf8");
    for (const aiFile of ["ai.ts", "aiBudget.ts", "checkInRules.ts", "checkInSummaries.ts"]) {
      expect(await read(aiFile)).not.toMatch(/photo/i);
    }
    for (const photoFile of ["photos.ts", "photoStorage.ts", "photoService.ts", "photoRoutes.ts"]) {
      expect(await read(photoFile)).not.toMatch(/from "\.\/ai"|checkInSummaries|summarizeCheckIn|generateProgramDraft/);
    }
  });
});
