import type { ProgressPhoto } from "@shared/coach";
import { PHOTO_CONSENT_VERSION } from "@shared/coach";
import * as db from "./db";
import { isAllowedLogDate, todayIso } from "./logs";
import {
  MAX_PHOTOS_PER_CLIENT,
  MAX_UPLOADS_PER_CLIENT_PER_DAY,
  PHOTO_POSES,
  PhotoRejectedError,
  cleanPhotoOneAtATime,
  newPhotoKeys,
  type PhotoPose,
} from "./photos";
import { getPhotoStorage } from "./photoStorage";

/**
 * Progress-photo workflows that combine the database and private storage.
 * Logs here name only ids and reasons: never images, keys or links.
 */

export type UploadRequest = {
  clientId: number;
  body: Buffer;
  takenOn: string | undefined;
  pose: string | undefined;
  consentVersion: string | undefined;
  adultConfirmed: string | undefined;
};

/** Checks consent, date, pose and limits, cleans the image and stores it privately. */
export async function savePhotoUpload(request: UploadRequest): Promise<{ count: number }> {
  if (request.consentVersion !== PHOTO_CONSENT_VERSION) {
    throw new PhotoRejectedError("Please tick the consent box before uploading.");
  }
  if (request.adultConfirmed !== "yes") {
    throw new PhotoRejectedError("Please confirm you are 18 or older before uploading.");
  }
  const takenOn = request.takenOn || todayIso();
  if (!isAllowedLogDate(takenOn)) throw new PhotoRejectedError("Choose a date from the last 60 days.");
  // Photos come in sets of front, side and back, grouped by date.
  const pose = request.pose as PhotoPose;
  if (!PHOTO_POSES.includes(pose)) throw new PhotoRejectedError("Each photo must be a front, side or back pose.");

  if ((await db.countActivePhotos(request.clientId)) >= MAX_PHOTOS_PER_CLIENT) {
    throw new PhotoLimitError(`You've reached ${MAX_PHOTOS_PER_CLIENT} photos. Ask your coach to remove some first.`);
  }
  if ((await db.countPhotosUploadedToday(request.clientId)) >= MAX_UPLOADS_PER_CLIENT_PER_DAY) {
    throw new PhotoLimitError("That's the most photos we can take today. Please try again tomorrow.");
  }

  const cleaned = await cleanPhotoOneAtATime(request.body);
  const storage = getPhotoStorage();
  const keys = newPhotoKeys(request.clientId);
  await storage.put(keys.storageKey, cleaned.photo);
  await storage.put(keys.thumbKey, cleaned.thumb);
  try {
    await db.insertProgressPhoto({
      clientId: request.clientId,
      storageKey: keys.storageKey,
      thumbKey: keys.thumbKey,
      takenOn,
      pose,
      width: cleaned.width,
      height: cleaned.height,
      bytes: cleaned.photo.length,
      consentAt: new Date(),
      consentVersion: PHOTO_CONSENT_VERSION,
    });
  } catch (error) {
    // Don't leave an unreferenced file behind if the database write fails.
    await Promise.allSettled([storage.remove(keys.storageKey), storage.remove(keys.thumbKey)]);
    throw error;
  }
  return { count: await db.countActivePhotos(request.clientId) };
}

export class PhotoLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PhotoLimitError";
  }
}

/** The coach's photos for one client, each with fresh 5-minute links. */
export async function listPhotosWithLinks(coachId: number, clientId: number): Promise<ProgressPhoto[]> {
  const rows = await db.listPhotosForCoach(coachId, clientId);
  if (rows.length === 0) return [];
  const storage = getPhotoStorage();
  return Promise.all(
    rows.map(async row => ({
      id: row.id,
      takenOn: row.takenOn,
      pose: row.pose,
      width: row.width,
      height: row.height,
      uploadedAt: new Date(row.uploadedAt).toISOString(),
      url: await storage.signedUrl(row.storageKey),
      thumbUrl: await storage.signedUrl(row.thumbKey),
    }))
  );
}

/**
 * Removes the stored files of every photo queued for deletion, then its row.
 * A photo whose files can't be removed yet stays queued (and hidden) and is
 * retried on the next run, so "deleted" always ends up deleted.
 */
export async function processPhotoDeletions(): Promise<{ removed: number; failed: number }> {
  const pending = await db.listPhotosAwaitingDeletion();
  if (pending.length === 0) return { removed: 0, failed: 0 };
  const storage = getPhotoStorage();
  let removed = 0;
  let failed = 0;
  for (const photo of pending) {
    try {
      await storage.remove(photo.storageKey);
      await storage.remove(photo.thumbKey);
      await db.removePhotoRow(photo.id);
      removed++;
    } catch (error) {
      failed++;
      console.warn(
        "[Photos] Deletion will be retried",
        JSON.stringify({ photoId: photo.id, reason: error instanceof Error ? error.message : String(error) })
      );
    }
  }
  return { removed, failed };
}

/** Retries queued photo deletions every few minutes while the server runs. */
export function startPhotoDeletionRetries(intervalMs = 10 * 60 * 1000): void {
  const run = () =>
    processPhotoDeletions().catch(error =>
      console.warn("[Photos] Deletion run skipped:", error instanceof Error ? error.message : String(error))
    );
  void run();
  setInterval(run, intervalMs).unref();
}
