import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterAll, describe, expect, it } from "vitest";
import { cleanPhoto, newPhotoKeys, PhotoRejectedError } from "./photos";
import { isValidPhotoKey, LocalPhotoStorage, verifyLocalPhotoLink } from "./photoStorage";

process.env.APP_SESSION_SECRET = "test-session-secret-that-is-at-least-64-characters-long-for-tests-123456";

/** A made-up, plain-colour test image: never a real photo. */
function testImage(width: number, height: number, format: "jpeg" | "png" | "webp" | "gif" = "jpeg") {
  return sharp({ create: { width, height, channels: 3, background: "#4a90d9" } }).toFormat(format).toBuffer();
}

describe("photo cleaning", () => {
  it("removes all hidden metadata, including GPS-style tags", async () => {
    const withSecrets = await sharp(await testImage(64, 48))
      .withExif({
        IFD0: { Artist: "SECRET-ARTIST-MARKER", ImageDescription: "GPS 33.9249 S 18.4241 E", Copyright: "SECRET-COPYRIGHT" },
      })
      .jpeg()
      .toBuffer();
    expect((await sharp(withSecrets).metadata()).exif).toBeDefined();

    const { photo, thumb } = await cleanPhoto(withSecrets);
    for (const output of [photo, thumb]) {
      const meta = await sharp(output).metadata();
      expect(meta.exif).toBeUndefined();
      expect(meta.icc).toBeUndefined();
      expect(meta.xmp).toBeUndefined();
      expect(output.includes("SECRET-ARTIST-MARKER")).toBe(false);
      expect(output.includes("33.9249")).toBe(false);
    }
  });

  it("turns sideways phone photos the right way up before removing the orientation tag", async () => {
    const sideways = await sharp(await testImage(40, 20)).withMetadata({ orientation: 6 }).jpeg().toBuffer();
    const { width, height } = await cleanPhoto(sideways);
    expect([width, height]).toEqual([20, 40]);
  });

  it("resizes big photos to at most 2048 px and makes a 480 px preview, always as JPEG", async () => {
    const big = await testImage(3000, 1500, "png");
    const result = await cleanPhoto(big);
    expect([result.width, result.height]).toEqual([2048, 1024]);
    const thumb = await sharp(result.thumb).metadata();
    expect(thumb.format).toBe("jpeg");
    expect(Math.max(thumb.width!, thumb.height!)).toBe(480);
    expect((await sharp(result.photo).metadata()).format).toBe("jpeg");
  });

  it("accepts JPEG, PNG and WebP", async () => {
    for (const format of ["jpeg", "png", "webp"] as const) {
      await expect(cleanPhoto(await testImage(30, 30, format))).resolves.toBeTruthy();
    }
  });

  it("refuses files that aren't really images, other formats, damaged and oversized files", async () => {
    await expect(cleanPhoto(Buffer.from("this is a text file renamed to photo.jpg"))).rejects.toBeInstanceOf(PhotoRejectedError);
    await expect(cleanPhoto(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>"))).rejects.toThrow(/JPEG, PNG or WebP/);
    await expect(cleanPhoto(await testImage(30, 30, "gif"))).rejects.toThrow(/JPEG, PNG or WebP/);
    const jpeg = await testImage(200, 200);
    await expect(cleanPhoto(jpeg.subarray(0, Math.floor(jpeg.length / 2)))).rejects.toBeInstanceOf(PhotoRejectedError);
    await expect(cleanPhoto(Buffer.alloc(10 * 1024 * 1024 + 1))).rejects.toThrow(/10 MB/);
    await expect(cleanPhoto(Buffer.alloc(0))).rejects.toThrow(/empty/);
  });
});

describe("storage keys", () => {
  it("are random, contain no names, and only this app's shape is accepted", () => {
    const a = newPhotoKeys(7);
    const b = newPhotoKeys(7);
    expect(a.storageKey).not.toBe(b.storageKey);
    expect(a.storageKey).toMatch(/^photos\/7\/[a-f0-9]{32}\.jpg$/);
    expect(a.thumbKey).toMatch(/^photos\/7\/[a-f0-9]{32}-thumb\.jpg$/);
    expect(isValidPhotoKey(a.storageKey)).toBe(true);
    expect(isValidPhotoKey("photos/7/../../.env")).toBe(false);
    expect(isValidPhotoKey("../secret.jpg")).toBe(false);
  });
});

describe("local private storage", () => {
  let root = "";
  afterAll(async () => {
    if (root) await rm(root, { recursive: true, force: true });
  });

  it("stores, serves through expiring signed links, and deletes", async () => {
    root = await mkdtemp(path.join(tmpdir(), "coachos-photos-"));
    const storage = new LocalPhotoStorage(root);
    const { storageKey } = newPhotoKeys(3);
    const data = await testImage(10, 10);

    await storage.put(storageKey, data);
    expect(await readFile(path.join(root, ...storageKey.split("/")))).toEqual(data);

    const now = Date.now();
    const url = new URL(await storage.signedUrl(storageKey, now), "http://local");
    const [key, expires, sig] = ["key", "expires", "sig"].map(name => url.searchParams.get(name) ?? undefined);
    expect(url.pathname).toBe("/api/photo-file");
    expect(verifyLocalPhotoLink(key, expires, sig, now)).toBe(storageKey);
    // Expired after 5 minutes, and useless if tampered with or pointed at another key.
    expect(verifyLocalPhotoLink(key, expires, sig, now + 5 * 60_000 + 1_000)).toBeNull();
    expect(verifyLocalPhotoLink(key, String(Number(expires) + 3600), sig, now)).toBeNull();
    expect(verifyLocalPhotoLink(newPhotoKeys(3).storageKey, expires, sig, now)).toBeNull();

    await storage.remove(storageKey);
    expect(await readdir(path.join(root, "photos", "3"))).toEqual([]);
  });
});
