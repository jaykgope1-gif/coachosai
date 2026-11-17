import sharp from "sharp";

/**
 * The coach's logo for the pages their clients see. Small and strict: the
 * upload must really be a PNG, JPEG or WebP image (SVG isn't accepted: it can
 * carry scripts), and it is re-saved from scratch as a small WebP, which also
 * drops any hidden metadata. The original bytes are never stored.
 */
export const MAX_LOGO_UPLOAD_BYTES = 500 * 1024;
export const LOGO_MAX_SIDE = 256;
const ALLOWED = ["png", "jpeg", "webp"];
const MAX_INPUT_PIXELS = 16_000_000;

export class LogoRejectedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LogoRejectedError";
  }
}

export async function cleanLogo(input: Buffer): Promise<{ image: Buffer; width: number; height: number }> {
  if (input.length === 0) throw new LogoRejectedError("That file is empty.");
  if (input.length > MAX_LOGO_UPLOAD_BYTES) throw new LogoRejectedError("Logos must be 500 KB or smaller.");
  let format: string | undefined;
  try {
    format = (await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS }).metadata()).format;
  } catch {
    throw new LogoRejectedError("That file isn't an image we can read. Please use a PNG, JPEG or WebP.");
  }
  if (!format || !ALLOWED.includes(format)) throw new LogoRejectedError("Please use a PNG, JPEG or WebP image.");
  const { data, info } = await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS })
    .rotate()
    .resize({ width: LOGO_MAX_SIDE, height: LOGO_MAX_SIDE, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 88 })
    .toBuffer({ resolveWithObject: true });
  return { image: data, width: info.width, height: info.height };
}

/** As a data URL, so client pages can show it without another request. */
export function logoDataUrl(image: Buffer | null | undefined): string | null {
  return image && image.length > 0 ? `data:image/webp;base64,${image.toString("base64")}` : null;
}
