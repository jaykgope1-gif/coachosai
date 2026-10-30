import { randomBytes } from "node:crypto";
import sharp from "sharp";

/**
 * Progress-photo rules and image cleaning. Photos are never passed to the AI
 * code (see photos.test.ts) and never written to logs.
 */

/** Real clients can upload only when PHOTOS_ENABLED=true (off by default). */
export function photosEnabled(): boolean {
  return process.env.PHOTOS_ENABLED === "true";
}

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const MAX_PHOTOS_PER_CLIENT = 100;
export const MAX_UPLOADS_PER_CLIENT_PER_DAY = 20;
/** Longest side of the stored photo and of its preview, in pixels. */
export const PHOTO_MAX_SIDE = 2048;
export const THUMB_MAX_SIDE = 480;
/** Refuse absurdly large images before decoding them (about 40 megapixels). */
const MAX_INPUT_PIXELS = 40_000_000;

export const ALLOWED_FORMATS = ["jpeg", "png", "webp"] as const;
/** A progress-photo set is one photo of each pose taken on the same date. */
export const PHOTO_POSES = ["front", "side", "back"] as const;
export type PhotoPose = (typeof PHOTO_POSES)[number];

export class PhotoRejectedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PhotoRejectedError";
  }
}

export type CleanPhoto = {
  photo: Buffer;
  thumb: Buffer;
  width: number;
  height: number;
};

/**
 * Opens the upload as a real image and re-saves it from scratch as a JPEG:
 * turned the right way up, resized, and with every piece of hidden metadata
 * (GPS location, camera, dates, comments) removed. The original bytes are
 * never stored.
 */
export async function cleanPhoto(input: Buffer): Promise<CleanPhoto> {
  if (input.length === 0) throw new PhotoRejectedError("That file is empty.");
  if (input.length > MAX_UPLOAD_BYTES) throw new PhotoRejectedError("Photos must be 10 MB or smaller.");

  let format: string | undefined;
  try {
    format = (await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS }).metadata()).format;
  } catch {
    throw new PhotoRejectedError("That file isn't a photo we can read. Please upload a JPEG, PNG or WebP image.");
  }
  if (!format || !(ALLOWED_FORMATS as readonly string[]).includes(format)) {
    throw new PhotoRejectedError("Please upload a JPEG, PNG or WebP photo.");
  }

  try {
    // failOn "error" refuses broken or truncated files instead of saving half an image.
    const base = sharp(input, { limitInputPixels: MAX_INPUT_PIXELS, failOn: "error" }).rotate();
    // sharp writes no metadata unless asked (withMetadata/keepExif), so EXIF and GPS are dropped.
    const photo = await base
      .clone()
      .resize({ width: PHOTO_MAX_SIDE, height: PHOTO_MAX_SIDE, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 82, mozjpeg: true })
      .toBuffer({ resolveWithObject: true });
    const thumb = await base
      .clone()
      .resize({ width: THUMB_MAX_SIDE, height: THUMB_MAX_SIDE, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 75, mozjpeg: true })
      .toBuffer();
    return { photo: photo.data, thumb, width: photo.info.width, height: photo.info.height };
  } catch {
    throw new PhotoRejectedError("That photo seems to be damaged. Please try another one.");
  }
}

/** Random, meaningless storage names: no client names or original file names. */
export function newPhotoKeys(clientId: number): { storageKey: string; thumbKey: string } {
  const id = randomBytes(16).toString("hex");
  return {
    storageKey: `photos/${clientId}/${id}.jpg`,
    thumbKey: `photos/${clientId}/${id}-thumb.jpg`,
  };
}

/** Decodes one image at a time so a burst of uploads can't exhaust the server's memory. */
let queue: Promise<unknown> = Promise.resolve();
export function cleanPhotoOneAtATime(input: Buffer): Promise<CleanPhoto> {
  const run = queue.then(() => cleanPhoto(input));
  queue = run.catch(() => undefined);
  return run;
}
