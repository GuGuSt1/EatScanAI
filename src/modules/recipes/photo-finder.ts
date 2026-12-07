import { eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { recipePhotos } from "@/db/schema";
import { callAiModel } from "@/lib/ai-client";

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0) % 999_999;
}

/**
 * Construit un prompt photo culinaire précis en anglais via gemini-3.5-flash-lite (~0.6s)
 * pour que l'image générée corresponde exactement aux ingrédients du plat.
 */
async function buildEnglishPhotoPrompt(
  recipeName: string,
  ingredients: string[],
): Promise<string> {
  const aiRes = await callAiModel({
    systemPrompt:
      "Write a short English food photography prompt (max 25 words) describing ONLY the exact dish and its visible ingredients on a modern ceramic plate in natural daylight. No text, no watermark. Return plain text only.",
    messages: [
      {
        role: "user",
        content: `Dish: "${recipeName}". Ingredients: ${ingredients.slice(0, 6).join(", ") || "none"}.`,
      },
    ],
    jsonMode: false,
    temperature: 0.2,
    timeoutMs: 6000,
  });

  const clean = aiRes?.text?.trim().replace(/^["']|["']$/g, "");
  if (clean && clean.length >= 10 && clean.length <= 240) {
    return `appetizing editorial food photography, ${clean}, daylight, sharp focus, no text`;
  }

  const ingText = ingredients.slice(0, 5).join(", ");
  return `appetizing editorial food photography of ${recipeName}${ingText ? ` with ${ingText}` : ""}, served on a clean ceramic plate, natural daylight, sharp focus, no text`;
}

/**
 * Génère une vraie photo culinaire IA 100% gratuite via Pollinations (modèle Flux).
 * Retourne un dataUrl JPEG prêt à être sauvegardé définitivement en base PostgreSQL.
 */
async function generateWithPollinationsFlux(
  recipeId: string,
  prompt: string,
): Promise<string | null> {
  const seed = hashSeed(recipeId);
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=800&height=450&nologo=true&model=flux&seed=${seed}`;

  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "EatScanAI/1.0" },
      signal: AbortSignal.timeout(18000),
    });
    if (!res.ok) return null;

    const contentType = res.headers.get("content-type") ?? "";
    if (!contentType.startsWith("image/")) return null;

    const arrayBuf = await res.arrayBuffer();
    if (arrayBuf.byteLength < 4000) return null;

    const base64 = Buffer.from(arrayBuf).toString("base64");
    const mime = contentType.split(";")[0]?.trim() || "image/jpeg";
    return `data:${mime};base64,${base64}`;
  } catch {
    return null;
  }
}

/**
 * Secours gratuit Wikimedia Commons si Pollinations est momentanément surchargé.
 */
async function searchWikimediaFallback(query: string): Promise<string | null> {
  const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(`${query} food filetype:bitmap`)}&gsrnamespace=6&gsrlimit=5&prop=imageinfo&iiprop=url|mime|size&iiurlwidth=800&format=json`;

  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "EatScanAI/1.0" },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;

    const data = (await res.json()) as {
      query?: {
        pages?: Record<
          string,
          {
            imageinfo?: Array<{
              url?: string;
              thumburl?: string;
              mime?: string;
              width?: number;
            }>;
          }
        >;
      };
    };

    for (const page of Object.values(data.query?.pages ?? {})) {
      const info = page.imageinfo?.[0];
      if (!info) continue;
      if (
        (info.mime === "image/jpeg" ||
          info.mime === "image/png" ||
          info.mime === "image/webp") &&
        (info.width ?? 0) >= 400
      ) {
        return info.thumburl || info.url || null;
      }
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Récupère en 1 requête SQL toutes les photos déjà sauvegardées pour une liste de recettes.
 */
export async function getStoredRecipePhotos(
  recipeIds: string[],
): Promise<Record<string, string>> {
  if (recipeIds.length === 0) return {};
  try {
    const db = getDb();
    const rows = await db
      .select({
        recipeId: recipePhotos.recipeId,
        imageDataUrl: recipePhotos.imageDataUrl,
      })
      .from(recipePhotos)
      .where(inArray(recipePhotos.recipeId, recipeIds));

    const map: Record<string, string> = {};
    for (const row of rows) {
      map[row.recipeId] = row.imageDataUrl;
    }
    return map;
  } catch {
    return {};
  }
}

const inFlightSearches = new Map<
  string,
  Promise<{ imageUrl: string; cached: boolean } | null>
>();

/**
 * Pipeline photo IA rapide & 100% gratuit :
 * 1. Retourne immédiatement l'image depuis PostgreSQL `recipe_photos` si déjà générée (0 ms).
 * 2. Génère un prompt fidèle en anglais avec Gemini 3.5 Flash-Lite (~0.6s).
 * 3. Génère la photo exacte du plat avec Pollinations Flux (~4s, 100% gratuit, sans clé).
 * 4. Sauvegarde définitivement l'image en base PostgreSQL (plus jamais régénérée).
 */
export async function findAndStoreRecipePhoto(params: {
  recipeId: string;
  recipeName: string;
  ingredients: string[];
}): Promise<{ imageUrl: string; cached: boolean } | null> {
  const { recipeId, recipeName, ingredients } = params;

  const existingPromise = inFlightSearches.get(recipeId);
  if (existingPromise) return existingPromise;

  const job = (async (): Promise<{ imageUrl: string; cached: boolean } | null> => {
    // 1. Cache permanent PostgreSQL
    try {
      const db = getDb();
      const [row] = await db
        .select({ imageDataUrl: recipePhotos.imageDataUrl })
        .from(recipePhotos)
        .where(eq(recipePhotos.recipeId, recipeId))
        .limit(1);

      if (row?.imageDataUrl) {
        return { imageUrl: row.imageDataUrl, cached: true };
      }
    } catch {
      // Continue
    }

    // 2. Prompt fidèle + génération IA Pollinations Flux (gratuit)
    const prompt = await buildEnglishPhotoPrompt(recipeName, ingredients);
    let imageUrl = await generateWithPollinationsFlux(recipeId, prompt);

    // 3. Fallback Wikimedia si Pollinations est momentanément indisponible
    if (!imageUrl) {
      imageUrl = await searchWikimediaFallback(recipeName);
    }

    if (!imageUrl) return null;

    // 4. Stockage permanent en base PostgreSQL
    try {
      const db = getDb();
      await db
        .insert(recipePhotos)
        .values({
          recipeId,
          imageDataUrl: imageUrl,
        })
        .onConflictDoNothing();
    } catch {
      // Retourne tout de même l'image générée
    }

    return { imageUrl, cached: false };
  })().finally(() => {
    inFlightSearches.delete(recipeId);
  });

  inFlightSearches.set(recipeId, job);
  return job;
}
