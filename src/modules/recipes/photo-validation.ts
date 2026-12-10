export const MAX_RECIPE_PHOTO_BYTES = 350 * 1024;
export const RECIPE_PHOTO_ID_REGEX = /^[a-zA-Z0-9:_-]{2,160}$/;

export type AllowedRecipePhotoMime = "image/webp" | "image/jpeg" | "image/png";

export interface ParsedRecipePhoto {
  mimeType: AllowedRecipePhotoMime;
  buffer: Buffer;
  normalizedDataUrl: string;
}

function hasValidMagicBytes(
  buffer: Buffer,
  mimeType: AllowedRecipePhotoMime,
): boolean {
  if (mimeType === "image/webp") {
    return (
      buffer.byteLength >= 12 &&
      buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
      buffer.subarray(8, 12).toString("ascii") === "WEBP"
    );
  }
  if (mimeType === "image/jpeg") {
    return (
      buffer.byteLength >= 3 &&
      buffer[0] === 0xff &&
      buffer[1] === 0xd8 &&
      buffer[2] === 0xff
    );
  }
  if (mimeType === "image/png") {
    return (
      buffer.byteLength >= 4 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    );
  }
  return false;
}

/**
 * Valide et décode une Data URL photo de recette (WebP, JPEG ou PNG uniquement, <= 350 Ko),
 * avec contrôle strict des magic bytes binaires.
 */
export function parseRecipePhotoDataUrl(
  raw: string,
): ParsedRecipePhoto | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  const match = trimmed.match(
    /^data:(image\/(?:webp|jpeg|jpg|png));base64,([A-Za-z0-9+/=]+)$/,
  );
  if (!match) return null;

  const rawMime = match[1];
  const base64 = match[2];
  if (!rawMime || !base64) return null;

  const mimeType: AllowedRecipePhotoMime =
    rawMime === "image/jpg" ? "image/jpeg" : (rawMime as AllowedRecipePhotoMime);

  let buffer: Buffer;
  try {
    buffer = Buffer.from(base64, "base64");
  } catch {
    return null;
  }

  if (buffer.byteLength < 100 || buffer.byteLength > MAX_RECIPE_PHOTO_BYTES) {
    return null;
  }

  if (!hasValidMagicBytes(buffer, mimeType)) {
    return null;
  }

  return {
    mimeType,
    buffer,
    normalizedDataUrl: `data:${mimeType};base64,${base64}`,
  };
}
