import { eq, inArray } from "drizzle-orm";
import { getDb, recipePhotos } from "@/db";
import { isDatabaseConfigured } from "@/lib/env";
import { parseRecipePhotoDataUrl } from "./photo-validation";

/**
 * Sauvegarde ou met à jour une photo utilisateur compressée dans PostgreSQL (`recipe_photos`).
 */
export async function saveUploadedRecipePhoto(
  recipeId: string,
  photoDataUrl: string,
): Promise<boolean> {
  if (!isDatabaseConfigured()) return false;

  const parsed = parseRecipePhotoDataUrl(photoDataUrl);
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
 * Retourne uniquement les IDs de recettes disposant d'une photo en base
 * (sans charger le contenu binaire/base64 en mémoire).
 */
export async function getUploadedRecipePhotoIds(
  recipeIds: string[],
): Promise<Set<string>> {
  if (recipeIds.length === 0 || !isDatabaseConfigured()) {
    return new Set();
  }

  try {
    const db = getDb();
    const rows = await db
      .select({ recipeId: recipePhotos.recipeId })
      .from(recipePhotos)
      .where(inArray(recipePhotos.recipeId, recipeIds));

    return new Set(rows.map((row) => row.recipeId));
  } catch {
    return new Set();
  }
}

/**
 * Récupère le binaire d'une photo stockée en base (ou une redirection HTTPS pour d'éventuelles
 * entrées legacy) afin de le servir directement avec cache HTTP immuable.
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
    if (!value) return null;

    if (value.startsWith("data:image/")) {
      const parsed = parseRecipePhotoDataUrl(value);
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
