export const MAX_RECIPE_PHOTO_BYTES = 350 * 1024;
export const MAX_AI_RECIPE_PHOTO_BYTES = 2 * 1024 * 1024;
export const RECIPE_PHOTO_ID_REGEX = /^[a-zA-Z0-9:_-]{2,160}$/;

export const PENDING_PHOTO_PREFIX = "pending:";
export const MAX_PHOTO_JOB_ATTEMPTS = 5;
export const PENDING_PHOTO_PUBLISH_TTL_MS = 48 * 60 * 60 * 1000;

export type AllowedRecipePhotoMime = "image/webp" | "image/jpeg" | "image/png";

export interface ParsedRecipePhoto {
  mimeType: AllowedRecipePhotoMime;
  buffer: Buffer;
  normalizedDataUrl: string;
}

export interface PendingPhotoJobPayload {
  name: string;
  ingredients: string[];
  mealType?: "breakfast" | "lunch" | "dinner" | "snack";
  attempts: number;
  queuedAt: string;
  lastError?: string;
}

export function detectImageMimeFromBuffer(
  buffer: Buffer,
): AllowedRecipePhotoMime | null {
  if (
    buffer.byteLength >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  if (
    buffer.byteLength >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return "image/jpeg";
  }
  if (
    buffer.byteLength >= 4 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return "image/png";
  }
  return null;
}

/**
 * Valide et décode une Data URL photo de recette (WebP, JPEG ou PNG uniquement),
 * avec contrôle strict des magic bytes binaires et d'un plafond de taille configurable.
 */
export function parseRecipePhotoDataUrl(
  raw: string,
  maxBytes: number = MAX_RECIPE_PHOTO_BYTES,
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

  if (buffer.byteLength < 100 || buffer.byteLength > maxBytes) {
    return null;
  }

  const detected = detectImageMimeFromBuffer(buffer);
  if (detected !== mimeType) {
    return null;
  }

  return {
    mimeType,
    buffer,
    normalizedDataUrl: `data:${mimeType};base64,${base64}`,
  };
}

export function isReadyPhotoValue(raw: string): boolean {
  return raw.startsWith("data:image/") || raw.startsWith("https://");
}

export function encodePendingPhotoJob(job: PendingPhotoJobPayload): string {
  const cleanName = job.name.trim().slice(0, 90) || "Plat maison";
  let cleanIngredients = job.ingredients
    .map((item) => item.trim().slice(0, 32))
    .filter(Boolean)
    .slice(0, 6);
  let cleanError = job.lastError?.trim().slice(0, 80);

  const build = () => {
    const payload: PendingPhotoJobPayload = {
      name: cleanName,
      ingredients: cleanIngredients,
      ...(job.mealType ? { mealType: job.mealType } : {}),
      attempts: Math.max(0, Math.floor(job.attempts)),
      queuedAt: job.queuedAt,
      ...(cleanError ? { lastError: cleanError } : {}),
    };
    return `${PENDING_PHOTO_PREFIX}${JSON.stringify(payload)}`;
  };

  let encoded = build();
  if (encoded.length > 480) {
    cleanError = cleanError?.slice(0, 32);
    encoded = build();
  }
  while (encoded.length > 480 && cleanIngredients.length > 0) {
    cleanIngredients = cleanIngredients.slice(0, -1);
    encoded = build();
  }
  return encoded.slice(0, 480);
}

export function parsePendingPhotoJob(
  raw: string,
): PendingPhotoJobPayload | null {
  if (typeof raw !== "string" || !raw.startsWith(PENDING_PHOTO_PREFIX)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      raw.slice(PENDING_PHOTO_PREFIX.length),
    ) as Partial<PendingPhotoJobPayload>;

    if (
      !parsed ||
      typeof parsed !== "object" ||
      typeof parsed.name !== "string" ||
      !Array.isArray(parsed.ingredients) ||
      typeof parsed.attempts !== "number" ||
      !Number.isFinite(parsed.attempts) ||
      parsed.attempts < 0 ||
      typeof parsed.queuedAt !== "string"
    ) {
      return null;
    }

    const mealType =
      parsed.mealType === "breakfast" ||
      parsed.mealType === "lunch" ||
      parsed.mealType === "dinner" ||
      parsed.mealType === "snack"
        ? parsed.mealType
        : undefined;

    return {
      name: parsed.name,
      ingredients: parsed.ingredients.filter(
        (x): x is string => typeof x === "string",
      ),
      ...(mealType ? { mealType } : {}),
      attempts: parsed.attempts,
      queuedAt: parsed.queuedAt,
      ...(typeof parsed.lastError === "string"
        ? { lastError: parsed.lastError }
        : {}),
    };
  } catch {
    return null;
  }
}

export function isPendingJobExpired(
  job: PendingPhotoJobPayload,
  nowMs: number = Date.now(),
): boolean {
  if (job.attempts >= MAX_PHOTO_JOB_ATTEMPTS) {
    return true;
  }
  const queuedMs = Date.parse(job.queuedAt);
  if (!Number.isFinite(queuedMs)) {
    return true;
  }
  return nowMs - queuedMs > PENDING_PHOTO_PUBLISH_TTL_MS;
}
