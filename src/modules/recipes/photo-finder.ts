import { eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { recipePhotos } from "@/db/schema";
import { callAiModel } from "@/lib/ai-client";

interface CandidateImage {
  title: string;
  url: string;
  width: number;
  height: number;
}

const queriesSchema = z.object({
  queries: z.array(z.string().min(2).max(80)).min(1).max(3),
});

const pickSchema = z.object({
  bestIndex: z.coerce.number().int().min(-1).max(20),
});

function extractJson(rawText: string): unknown {
  const trimmed = rawText.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1]!.trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start !== -1 && end > start) {
      return JSON.parse(candidate.slice(start, end + 1));
    }
    throw new Error("Invalid JSON");
  }
}

async function generateSearchQueries(
  recipeName: string,
  ingredients: string[],
): Promise<string[]> {
  const aiRes = await callAiModel({
    systemPrompt:
      "Tu es un expert culinaire. Génère des requêtes courtes en anglais (2 à 5 mots) pour trouver une vraie photo appétissante d'un plat sur Wikimedia Commons. Réponds uniquement en JSON valide.",
    messages: [
      {
        role: "user",
        content: `Plat : "${recipeName}"\nIngrédients : ${ingredients.slice(0, 6).join(", ") || "non précisés"}\n\nRenvoie 2 requêtes en anglais : la 1re très précise sur le plat, la 2e un peu plus large (ex: ["grilled salmon sweet potato", "grilled salmon plate"]).\nJSON : { "queries": ["...", "..."] }`,
      },
    ],
    jsonMode: true,
    temperature: 0.2,
    timeoutMs: 12000,
  });

  if (aiRes?.text) {
    try {
      const parsed = queriesSchema.safeParse(extractJson(aiRes.text));
      if (parsed.success && parsed.data.queries.length > 0) {
        return parsed.data.queries;
      }
    } catch {
      // Fallback sur le nom du plat
    }
  }

  return [recipeName];
}

async function searchWikimediaFoodPhotos(
  query: string,
): Promise<CandidateImage[]> {
  const searchQuery = `${query} filetype:bitmap`;
  const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(searchQuery)}&gsrnamespace=6&gsrlimit=8&prop=imageinfo&iiprop=url|mime|size&iiurlwidth=960&format=json`;

  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "EatScanAI/1.0 (https://eatscan.ai)" },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return [];

    const data = (await res.json()) as {
      query?: {
        pages?: Record<
          string,
          {
            title?: string;
            imageinfo?: Array<{
              url?: string;
              thumburl?: string;
              mime?: string;
              width?: number;
              height?: number;
            }>;
          }
        >;
      };
    };

    const pages = Object.values(data.query?.pages ?? {});
    const results: CandidateImage[] = [];

    for (const page of pages) {
      const info = page.imageinfo?.[0];
      if (!info) continue;
      const mime = info.mime ?? "";
      if (
        mime !== "image/jpeg" &&
        mime !== "image/png" &&
        mime !== "image/webp"
      ) {
        continue;
      }
      const w = info.width ?? 0;
      const h = info.height ?? 0;
      if (w < 400 || h < 250) continue;

      const cleanTitle = (page.title ?? "").replace(/^File:/i, "");
      // Évite les icônes, logos, cartes, schémas
      if (/\b(logo|icon|map|diagram|flag|chart|svg)\b/i.test(cleanTitle)) {
        continue;
      }

      const imageUrl = info.thumburl || info.url;
      if (!imageUrl) continue;

      results.push({
        title: cleanTitle,
        url: imageUrl,
        width: w,
        height: h,
      });
    }

    return results;
  } catch {
    return [];
  }
}

async function pickBestCandidateWithAi(
  recipeName: string,
  ingredients: string[],
  candidates: CandidateImage[],
): Promise<CandidateImage | null> {
  if (candidates.length === 0) return null;
  if (candidates.length === 1) return candidates[0]!;

  const listText = candidates
    .map((c, idx) => `${idx}: ${c.title} (${c.width}x${c.height})`)
    .join("\n");

  const aiRes = await callAiModel({
    systemPrompt:
      "Tu choisis la meilleure photo culinaire correspondant à un plat parmi une liste de fichiers Wikimedia Commons. Privilégie un plat cuisiné/dressé correspondant aux ingrédients principaux, format paysage si possible. Réponds uniquement en JSON valide.",
    messages: [
      {
        role: "user",
        content: `Plat recherché : "${recipeName}"\nIngrédients : ${ingredients.slice(0, 8).join(", ")}\n\nCandidats :\n${listText}\n\nRenvoie l'index (0 à ${candidates.length - 1}) de la photo la plus fidèle au plat (ou -1 si aucune ne correspond vraiment).\nJSON : { "bestIndex": 0 }`,
      },
    ],
    jsonMode: true,
    temperature: 0.1,
    timeoutMs: 12000,
  });

  if (aiRes?.text) {
    try {
      const parsed = pickSchema.safeParse(extractJson(aiRes.text));
      if (
        parsed.success &&
        parsed.data.bestIndex >= 0 &&
        parsed.data.bestIndex < candidates.length
      ) {
        return candidates[parsed.data.bestIndex]!;
      }
      if (parsed.success && parsed.data.bestIndex === -1) {
        return null;
      }
    } catch {
      // Fallback sur le premier candidat paysage
    }
  }

  return (
    candidates.find((c) => c.width >= c.height) ?? candidates[0] ?? null
  );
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

// Verrou anti-doublon pour éviter 2 recherches simultanées sur le même plat
const inFlightSearches = new Map<
  string,
  Promise<{ imageUrl: string; cached: boolean } | null>
>();

/**
 * Pipeline gratuit IA textuelle + Wikimedia Commons + stockage permanent PostgreSQL :
 * 1. Retourne immédiatement l'URL si déjà stockée dans `recipe_photos`.
 * 2. Sinon, Gemini 3.5 Flash génère les meilleurs mots-clés culinaires.
 * 3. Recherche des vraies photos libres sur Wikimedia Commons.
 * 4. Gemini 3.5 Flash sélectionne la photo qui correspond le mieux au plat.
 * 5. Sauvegarde le lien définitivement en base PostgreSQL.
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
      // Continue même si la table n'est pas encore prête
    }

    // 2. Mots-clés culinaires générés par IA textuelle
    const queries = await generateSearchQueries(recipeName, ingredients);

    // 3. Recherche réelle sur Wikimedia Commons (dédoublonnée par URL)
    const seenUrls = new Set<string>();
    const allCandidates: CandidateImage[] = [];

    for (const q of queries) {
      const found = await searchWikimediaFoodPhotos(q);
      for (const item of found) {
        if (!seenUrls.has(item.url)) {
          seenUrls.add(item.url);
          allCandidates.push(item);
        }
      }
      if (allCandidates.length >= 10) break;
    }

    if (allCandidates.length === 0) return null;

    // 4. Sélection de la photo la plus fidèle par IA textuelle
    const best =
      (await pickBestCandidateWithAi(
        recipeName,
        ingredients,
        allCandidates.slice(0, 12),
      )) ?? allCandidates[0]!;

    // 5. Sauvegarde permanente en base PostgreSQL
    try {
      const db = getDb();
      await db
        .insert(recipePhotos)
        .values({
          recipeId,
          imageDataUrl: best.url,
        })
        .onConflictDoNothing();
    } catch {
      // Retourne tout de même l'URL trouvée
    }

    return { imageUrl: best.url, cached: false };
  })().finally(() => {
    inFlightSearches.delete(recipeId);
  });

  inFlightSearches.set(recipeId, job);
  return job;
}
