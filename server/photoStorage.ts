import { createHmac, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

/**
 * Private storage for progress photos. Nothing here ever produces a public,
 * permanent URL: viewing always goes through a signed link that expires.
 *
 * PHOTO_STORAGE=local  files in a private folder (PHOTO_LOCAL_DIR, default
 *                      ./.local-photo-storage), served by this app through
 *                      HMAC-signed links. For development only.
 * PHOTO_STORAGE=s3     any S3-compatible private bucket (Cloudflare R2,
 *                      Backblaze B2, AWS S3) via S3_ENDPOINT, S3_BUCKET,
 *                      S3_REGION, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY.
 */

/** Viewing links expire after this long. */
export const SIGNED_URL_TTL_SECONDS = 5 * 60;

/** Only keys this app generates are accepted: photos/<clientId>/<random>.jpg */
const KEY_PATTERN = /^photos\/\d+\/[a-z0-9-]{16,64}(-thumb)?\.jpg$/;

export function isValidPhotoKey(key: string): boolean {
  return KEY_PATTERN.test(key);
}

export interface PhotoStorage {
  readonly kind: "local" | "s3";
  put(key: string, data: Buffer): Promise<void>;
  remove(key: string): Promise<void>;
  signedUrl(key: string): Promise<string>;
}

function assertKey(key: string) {
  if (!isValidPhotoKey(key)) throw new Error("Invalid photo storage key");
}

/* ------------------------------------------------------------- local folder */

function localUrlSecret(): string {
  const secret = process.env.APP_SESSION_SECRET;
  if (!secret) throw new Error("APP_SESSION_SECRET is required for photo links");
  // A separate key derived from the session secret, so photo links can't be confused with sessions.
  return createHmac("sha256", secret).update("progress-photo-links").digest("hex");
}

function localSignature(key: string, expires: number): string {
  return createHmac("sha256", localUrlSecret()).update(`${key}\n${expires}`).digest("base64url");
}

/** Checks a local signed link; returns the key when valid and not expired. */
export function verifyLocalPhotoLink(
  key: string | undefined,
  expires: string | undefined,
  signature: string | undefined,
  now = Date.now()
): string | null {
  if (!key || !expires || !signature || !isValidPhotoKey(key)) return null;
  const expiresAt = Number(expires);
  if (!Number.isInteger(expiresAt) || expiresAt * 1000 < now) return null;
  const expected = Buffer.from(localSignature(key, expiresAt));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  return key;
}

export class LocalPhotoStorage implements PhotoStorage {
  readonly kind = "local" as const;
  constructor(private readonly root: string) {}

  private file(key: string): string {
    assertKey(key);
    return path.join(this.root, ...key.split("/"));
  }

  async put(key: string, data: Buffer): Promise<void> {
    const file = this.file(key);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, data);
  }

  async read(key: string): Promise<Buffer> {
    return readFile(this.file(key));
  }

  async remove(key: string): Promise<void> {
    await rm(this.file(key), { force: true });
  }

  async signedUrl(key: string, now = Date.now()): Promise<string> {
    assertKey(key);
    const expires = Math.floor(now / 1000) + SIGNED_URL_TTL_SECONDS;
    const params = new URLSearchParams({ key, expires: String(expires), sig: localSignature(key, expires) });
    return `/api/photo-file?${params.toString()}`;
  }
}

/* ------------------------------------------------------- S3-compatible bucket */

export class S3PhotoStorage implements PhotoStorage {
  readonly kind = "s3" as const;
  private readonly client: S3Client;

  constructor(
    private readonly bucket: string,
    options: { endpoint?: string; region: string; accessKeyId: string; secretAccessKey: string }
  ) {
    this.client = new S3Client({
      region: options.region,
      endpoint: options.endpoint || undefined,
      credentials: { accessKeyId: options.accessKeyId, secretAccessKey: options.secretAccessKey },
    });
  }

  async put(key: string, data: Buffer): Promise<void> {
    assertKey(key);
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: data,
        ContentType: "image/jpeg",
        CacheControl: "private, no-store",
      })
    );
  }

  async remove(key: string): Promise<void> {
    assertKey(key);
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }

  async signedUrl(key: string): Promise<string> {
    assertKey(key);
    return getSignedUrl(
      this.client,
      new GetObjectCommand({ Bucket: this.bucket, Key: key, ResponseCacheControl: "private, no-store" }),
      { expiresIn: SIGNED_URL_TTL_SECONDS }
    );
  }
}

/* -------------------------------------------------------------- selection */

let configured: PhotoStorage | null = null;

/** The storage chosen by PHOTO_STORAGE. Local storage is refused in production. */
export function getPhotoStorage(): PhotoStorage {
  if (configured) return configured;
  const kind = (process.env.PHOTO_STORAGE || (process.env.NODE_ENV === "production" ? "s3" : "local")).trim();

  if (kind === "local") {
    if (process.env.NODE_ENV === "production") {
      throw new Error("PHOTO_STORAGE=local is for development only; configure an S3-compatible bucket");
    }
    configured = new LocalPhotoStorage(
      path.resolve(process.env.PHOTO_LOCAL_DIR || path.join(process.cwd(), ".local-photo-storage"))
    );
    return configured;
  }

  if (kind === "s3") {
    const bucket = process.env.S3_BUCKET;
    const accessKeyId = process.env.S3_ACCESS_KEY_ID;
    const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY;
    if (!bucket || !accessKeyId || !secretAccessKey) {
      throw new Error("Photo storage is not configured (S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY)");
    }
    configured = new S3PhotoStorage(bucket, {
      endpoint: process.env.S3_ENDPOINT,
      region: process.env.S3_REGION || "auto",
      accessKeyId,
      secretAccessKey,
    });
    return configured;
  }

  throw new Error(`Unknown PHOTO_STORAGE "${kind}" (use "local" or "s3")`);
}

/** Tests swap in their own storage. */
export function setPhotoStorageForTests(storage: PhotoStorage | null): void {
  configured = storage;
}
