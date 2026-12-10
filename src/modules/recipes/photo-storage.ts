import { and, asc, eq, inArray, like, sql } from "drizzle-orm";
import { getDb, recipePhotos } from "@/db";
import { isDatabaseConfigured } from "@/lib/env";
import {
  MAX_AI_RECIPE_PHOTO_BYTES,
  MAX_PHOTO_JOB_ATTEMPTS,
  MAX_RECIPE_PHOTO_BYTES,
  PENDING_PHOTO_PREFIX,
  encodePendingPhotoJob,
  isPendingJobExpired,
  isReadyPhotoValue,
  parsePendingPhotoJob,
  parseRecipePhotoDataUrl,
  type PendingPhotoJobPayload,
} from "./photo-validation";

export type RecipePhotoState = "ready" | "pending" | "expired_pending";

/**
 * Sauvegarde ou met à jour une photo (utilisateur ou générée par l'IA) dans PostgreSQL (`recipe_photos`).
 */
export async function saveUploadedRecipePhoto(
  recipeId: string,
  photoDataUrl: string,
  maxBytes: number = MAX_RECIPE_PHOTO_BYTES,
): Promise<boolean> {
  if (!isDatabaseConfigured()) return false;

  const parsed = parseRecipePhotoDataUrl(photoDataUrl, maxBytes);
  if (!parsed) return false;

  try {
    const db = getDb();
    await db
      .insert(recipePhotos)
      .values({
        recipeId,
        imageDataUrl: parsed.normalizedDataUrl,
      })
      .onConflictDoUpdate({
        target: recipePhotos.recipeId,
        set: {
          imageDataUrl: parsed.normalizedDataUrl,
          createdAt: new Date(),
        },
      });
    return true;
  } catch {
    return false;
  }
}

/**
 * Inspecte l'état photo (`ready`, `pending`, `expired_pending`) d'un lot de recettes
 * via une projection SQL bornée à 512 caractères (sans charger les images base64).
 */
export async function getRecipePhotoStates(
  recipeIds: string[],
): Promise<Map<string, RecipePhotoState>> {
  const states = new Map<string, RecipePhotoState>();
  if (recipeIds.length === 0 || !isDatabaseConfigured()) {
    return states;
  }

  try {
    const db = getDb();
    const rows = await db
      .select({
        recipeId: recipePhotos.recipeId,
        preview: sql<string>`left(${recipePhotos.imageDataUrl}, 512)`,
      })
      .from(recipePhotos)
      .where(inArray(recipePhotos.recipeId, recipeIds));

    for (const row of rows) {
      if (isReadyPhotoValue(row.preview)) {
        states.set(row.recipeId, "ready");
        continue;
      }
      const pendingJob = parsePendingPhotoJob(row.preview);
      if (pendingJob) {
        states.set(
          row.recipeId,
          isPendingJobExpired(pendingJob) ? "expired_pending" : "pending",
        );
      }
    }
  } catch {
    return states;
  }

  return states;
}

/**
 * Retourne uniquement les IDs de recettes disposant déjà d'une photo prête en base.
 */
export async function getUploadedRecipePhotoIds(
  recipeIds: string[],
): Promise<Set<string>> {
  const states = await getRecipePhotoStates(recipeIds);
  const ready = new Set<string>();
  for (const [id, state] of states.entries()) {
    if (state === "ready") ready.add(id);
  }
  return ready;
}

/**
 * Met en file d'attente différée (cron quotidien 24h) la génération photo d'une recette,
 * sans jamais écraser une photo déjà prête.
 */
export async function enqueuePendingRecipePhoto(
  recipeId: string,
  job: PendingPhotoJobPayload,
): Promise<boolean> {
  if (!isDatabaseConfigured()) return false;

  try {
    const existingStates = await getRecipePhotoStates([recipeId]);
    if (existingStates.get(recipeId) === "ready") {
      return true;
    }

    const encoded = encodePendingPhotoJob(job);
    const db = getDb();
    await db
      .insert(recipePhotos)
      .values({
        recipeId,
        imageDataUrl: encoded,
      })
      .onConflictDoUpdate({
        target: recipePhotos.recipeId,
        set: {
          imageDataUrl: encoded,
        },
      });
    return true;
  } catch {
    return false;
  }
}

export async function updatePendingRecipePhotoJob(
  recipeId: string,
  job: PendingPhotoJobPayload,
): Promise<void> {
  if (!isDatabaseConfigured()) return;

  try {
    const db = getDb();
    await db
      .update(recipePhotos)
      .set({ imageDataUrl: encodePendingPhotoJob(job) })
      .where(
        and(
          eq(recipePhotos.recipeId, recipeId),
          like(recipePhotos.imageDataUrl, `${PENDING_PHOTO_PREFIX}%`),
        ),
      );
  } catch {
    // Non bloquant
  }
}

export async function listPendingRecipePhotoJobs(
  limit = 10,
): Promise<Array<{ recipeId: string; job: PendingPhotoJobPayload }>> {
  if (!isDatabaseConfigured() || limit <= 0) return [];

  try {
    const db = getDb();
    const rows = await db
      .select({
        recipeId: recipePhotos.recipeId,
        imageDataUrl: recipePhotos.imageDataUrl,
      })
      .from(recipePhotos)
      .where(like(recipePhotos.imageDataUrl, `${PENDING_PHOTO_PREFIX}%`))
      .orderBy(asc(recipePhotos.createdAt))
      .limit(limit * 2);

    const jobs: Array<{ recipeId: string; job: PendingPhotoJobPayload }> = [];
    for (const row of rows) {
      const parsed = parsePendingPhotoJob(row.imageDataUrl);
      if (!parsed) continue;
      if (parsed.attempts >= MAX_PHOTO_JOB_ATTEMPTS) continue;
      jobs.push({ recipeId: row.recipeId, job: parsed });
      if (jobs.length >= limit) break;
    }
    return jobs;
  } catch {
    return [];
  }
}

/**
 * Récupère le binaire d'une photo prête stockée en base (ou une redirection HTTPS legacy)
 * afin de le servir directement avec cache HTTP immuable.
 */
export async function getStoredRecipePhoto(
  recipeId: string,
): Promise<{ buffer: Buffer; mimeType: string } | { redirectUrl: string } | null> {
  if (!isDatabaseConfigured()) return null;

  try {
    const db = getDb();
    const [row] = await db
      .select({ imageDataUrl: recipePhotos.imageDataUrl })
      .from(recipePhotos)
      .where(eq(recipePhotos.recipeId, recipeId))
      .limit(1);

    const value = row?.imageDataUrl;
    if (!value || value.startsWith(PENDING_PHOTO_PREFIX)) return null;

    if (value.startsWith("data:image/")) {
      const parsed = parseRecipePhotoDataUrl(value, MAX_AI_RECIPE_PHOTO_BYTES);
      if (!parsed) return null;
      return {
        buffer: parsed.buffer,
        mimeType: parsed.mimeType,
      };
    }

    if (value.startsWith("https://")) {
      try {
        const parsedUrl = new URL(value);
        if (parsedUrl.protocol === "https:") {
          return { redirectUrl: parsedUrl.toString() };
        }
      } catch {
        return null;
      }
    }

    return null;
  } catch {
    return null;
  }
}
