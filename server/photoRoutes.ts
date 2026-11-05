import express, { type Express, type Request, type Response } from "express";
import { readSessionToken, verifySessionToken } from "./_core/auth";
import * as db from "./db";
import type { ClientRow } from "../drizzle/schema";
import { enforceLimit, requestIp } from "./limits";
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

/**
 * Everything cheap is checked before a single byte of the image is read, so
 * junk uploads (photos off, a made-up link, a wrong type or an oversized
 * file) cost the server nothing: their bodies are never held in memory.
 * Returns the client, or null after sending the refusal.
 */
async function checkBeforeReading(req: Request, res: Response): Promise<ClientRow | null> {
  const refuse = (status: number, message: string) => {
    // The unread body is thrown away as it streams in (never held in memory), so
    // the phone still gets the message; absurdly large bodies are cut off instead.
    const declaredBytes = Number(req.headers["content-length"]);
    if (!Number.isFinite(declaredBytes) || declaredBytes > 4 * MAX_UPLOAD_BYTES || req.complete) {
      res.set("Connection", "close");
      fail(res, status, message);
      return null;
    }
    // Answer once the discarded body has arrived (a reply sent mid-upload reaches the phone as a dropped connection).
    let answered = false;
    const answer = () => {
      if (answered) return;
      answered = true;
      clearTimeout(timer);
      fail(res, status, message);
    };
    const timer = setTimeout(() => {
      res.set("Connection", "close");
      answer();
    }, 30_000);
    req.on("end", answer);
    req.on("error", answer);
    req.resume();
    return null;
  };
  if (!photosEnabled()) return refuse(404, "Photo uploads aren't switched on yet.");

  const token = header(req, "x-client-link");
  if (!token || token.length < 8 || token.length > 64) {
    return refuse(404, "This link is no longer active. Ask your coach for a new one.");
  }
  try {
    enforceLimit("publicAnyIp", requestIp(req));
    enforceLimit("publicPhotoUpload", requestIp(req), token);
  } catch (error) {
    return refuse(429, error instanceof Error ? error.message : "Please try again later.");
  }
  const declared = Number(req.headers["content-length"]);
  if (Number.isFinite(declared) && declared > MAX_UPLOAD_BYTES) return refuse(413, "Photos must be 10 MB or smaller.");
  const type = (header(req, "content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (!ALLOWED_TYPES.includes(type)) return refuse(415, "Please upload a JPEG, PNG or WebP photo.");

  const client = await db.getClientByToken(token);
  if (!client) return refuse(404, "This link is no longer active. Ask your coach for a new one.");
  const session = verifySessionToken(readSessionToken(req));
  if (session && session.coachId !== client.coachId) {
    return refuse(403, "This link is not available to this account.");
  }
  return client;
}

async function handleUpload(req: Request, res: Response, client: ClientRow) {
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
  app.post("/api/photos/upload", (req, res) => {
    void (async () => {
      let client: ClientRow | null;
      try {
        client = await checkBeforeReading(req, res);
      } catch (error) {
        console.error("[Photos] Upload check failed", JSON.stringify({ reason: error instanceof Error ? error.message : String(error) }));
        res.set("Connection", "close");
        return fail(res, 503, "We couldn't save that photo right now. Please try again in a minute.");
      }
      if (!client) return;
      const found = client;
      // Only now is the image read (still capped at 10 MB while streaming).
      rawImage(req, res, error => {
        if (!error) return void handleUpload(req, res, found);
        const status = (error as { status?: number }).status;
        if (status === 413) return fail(res, 413, "Photos must be 10 MB or smaller.");
        return fail(res, 400, "We couldn't read that upload. Please try again.");
      });
    })();
  });
  app.get("/api/photo-file", (req, res) => {
    void handleLocalFile(req, res);
  });
}
