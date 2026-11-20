import express, { type Express, type Request, type Response } from "express";
import { readSessionToken, verifySessionToken } from "./_core/auth";
import * as db from "./db";
import { noteEvent } from "./spikes";
import { APP_PAUSED_MSG, lockdownMode } from "./_core/lockdown";
import { countUse, enforceLimit, limitReached, requestIp } from "./limits";
import { MAX_UPLOAD_BYTES, PhotoRejectedError, photosEnabled } from "./photos";
import { PhotoLimitError, savePhotoUpload } from "./photoService";
import { LocalPhotoStorage, getPhotoStorage, verifyLocalPhotoLink } from "./photoStorage";

/**
 * Plain HTTP routes for progress photos (tRPC carries JSON, not image bytes).
 *
 * POST /api/photos/upload   the client's private link sends one image. Details
 *                           travel in headers so nothing about the photo ends
 *                           up in a URL: X-Client-Link, X-Photo-Date,
 *                           X-Photo-Pose, X-Photo-Consent, X-Photo-Adult.
 * GET  /api/photo-file      serves a photo through a signed, expiring link
 *                           (local development storage only).
 */

const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];
const rawImage = express.raw({ type: ALLOWED_TYPES, limit: MAX_UPLOAD_BYTES });

function fail(res: Response, status: number, message: string) {
  res.status(status).set("Cache-Control", "no-store").json({ error: message });
}

function header(req: Request, name: string): string | undefined {
  const value = req.headers[name];
  return typeof value === "string" ? value.trim() : undefined;
}

/** Photos read into memory at the same moment, at most (10 MB each). More wait their turn. */
export const MAX_UPLOADS_AT_ONCE = 3;
let uploadsInFlight = 0;

/** A refusal sent before the photo is read: close the connection rather than receive the rest. */
function refuseEarly(res: Response, status: number, message: string) {
  res.set("Connection", "close");
  fail(res, status, message);
}

/**
 * Every check that doesn't need the photo itself, done before a single byte
 * of it is read. Without this, anyone could make the server hold 10 MB per
 * request in memory (even with photos switched off) and run it out of memory.
 */
async function checkBeforeReading(req: Request, res: Response, next: () => void) {
  if (lockdownMode() === "all") return refuseEarly(res, 503, APP_PAUSED_MSG);
  if (!photosEnabled()) return refuseEarly(res, 404, "Photo uploads aren't switched on yet.");

  const token = header(req, "x-client-link");
  if (!token || token.length < 8 || token.length > 64) {
    return refuseEarly(res, 404, "This link is no longer active. Ask your coach for a new one.");
  }
  const guessing = limitReached("publicLinkMiss", requestIp(req));
  if (guessing) return refuseEarly(res, 429, guessing);
  const declared = Number(req.headers["content-length"]);
  if (Number.isFinite(declared) && declared > MAX_UPLOAD_BYTES) return refuseEarly(res, 413, "Photos must be 10 MB or smaller.");
  if (!ALLOWED_TYPES.includes(String(req.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase())) {
    return refuseEarly(res, 415, "Please upload a JPEG, PNG or WebP photo.");
  }
  try {
    enforceLimit("publicPhotoUpload", requestIp(req), token);
  } catch (error) {
    return refuseEarly(res, 429, error instanceof Error ? error.message : "Please try again later.");
  }

  const client = await db.getClientByToken(token);
  if (!client) {
    countUse("publicLinkMiss", requestIp(req));
    if (limitReached("publicLinkMiss", requestIp(req))) noteEvent("linkGuessing");
    return refuseEarly(res, 404, "This link is no longer active. Ask your coach for a new one.");
  }
  const session = verifySessionToken(readSessionToken(req));
  if (session && session.coachId !== client.coachId) {
    return refuseEarly(res, 403, "This link is not available to this account.");
  }

  if (uploadsInFlight >= MAX_UPLOADS_AT_ONCE) {
    res.set("Retry-After", "10");
    return refuseEarly(res, 503, "Lots of photos are arriving right now. Please try again in a few seconds.");
  }
  uploadsInFlight += 1;
  let released = false;
  const release = () => {
    if (!released) {
      released = true;
      uploadsInFlight -= 1;
    }
  };
  res.on("finish", release);
  res.on("close", release);
  res.locals.photoClient = client;
  next();
}

async function handleUpload(req: Request, res: Response) {
  const client = res.locals.photoClient as Awaited<ReturnType<typeof db.getClientByToken>> & object;
  if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
    return fail(res, 415, "Please upload a JPEG, PNG or WebP photo.");
  }

  try {
    const { count } = await savePhotoUpload({
      clientId: client.id,
      body: req.body,
      takenOn: header(req, "x-photo-date"),
      pose: header(req, "x-photo-pose"),
      consentVersion: header(req, "x-photo-consent"),
      adultConfirmed: header(req, "x-photo-adult"),
    });
    res.status(201).set("Cache-Control", "no-store").json({ saved: true, count });
  } catch (error) {
    if (error instanceof PhotoRejectedError) return fail(res, 400, error.message);
    if (error instanceof PhotoLimitError) return fail(res, 429, error.message);
    // Never log the image, its link or the client's details: just the id and reason.
    console.error(
      "[Photos] Upload failed",
      JSON.stringify({ clientId: client.id, reason: error instanceof Error ? error.message : String(error) })
    );
    fail(res, 500, "We couldn't save that photo. Please try again.");
  }
}

async function handleLocalFile(req: Request, res: Response) {
  const query = (name: string) => (typeof req.query[name] === "string" ? (req.query[name] as string) : undefined);
  let storage;
  try {
    storage = getPhotoStorage();
  } catch {
    return res.status(404).end();
  }
  if (!(storage instanceof LocalPhotoStorage)) return res.status(404).end();
  const key = verifyLocalPhotoLink(query("key"), query("expires"), query("sig"));
  if (!key) return res.status(403).type("text/plain").send("This photo link has expired.");
  try {
    const data = await storage.read(key);
    res
      .status(200)
      .set({
        "Content-Type": "image/jpeg",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": "inline",
      })
      .send(data);
  } catch {
    res.status(404).end();
  }
}

export function registerPhotoRoutes(app: Express): void {
  app.post(
    "/api/photos/upload",
    (req, res, next) => {
      checkBeforeReading(req, res, next).catch(error => {
        console.error("[Photos] Upload check failed", JSON.stringify({ reason: error instanceof Error ? error.message : String(error) }));
        if (!res.headersSent) refuseEarly(res, 500, "We couldn't save that photo. Please try again.");
      });
    },
    (req, res, next) =>
    rawImage(req, res, error => {
      if (!error) return next();
      const status = (error as { status?: number }).status;
      if (status === 413) return fail(res, 413, "Photos must be 10 MB or smaller.");
      return fail(res, 400, "We couldn't read that upload. Please try again.");
    })
  , (req, res) => {
    void handleUpload(req, res);
  });
  app.get("/api/photo-file", (req, res) => {
    void handleLocalFile(req, res);
  });
}
