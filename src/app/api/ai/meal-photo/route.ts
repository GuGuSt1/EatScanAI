import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { recipePhotos } from "@/db/schema";

const requestSchema = z.object({
  recipeId: z
    .string()
    .trim()
    .regex(/^[a-z0-9-]+$/i, "ID recette invalide"),
  recipeName: z.string().trim().min(2).max(150),
  ingredients: z.array(z.string()).max(12).default([]),
});

const GENERATED_DIR = path.join(process.cwd(), "public", "meals", "generated");

// Verrou anti-doublon si 2 requêtes arrivent en même temps pour la même recette
const inFlightGenerations = new Map<
  string,
  Promise<{ imageUrl: string; cached: boolean }>
>();

async function generateAndPersistPhoto(params: {
  recipeId: string;
  recipeName: string;
  ingredients: string[];
}): Promise<{ imageUrl: string; cached: boolean }> {
  const { recipeId, recipeName, ingredients } = params;
  const cachedFile = path.join(GENERATED_DIR, `${recipeId}.png`);
  const publicUrl = `/meals/generated/${recipeId}.png`;

  // 1. Vérification cache permanent PostgreSQL (fonctionne en local ET sur Vercel)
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
    // Table pas encore créée ou DB indisponible : on continue sur le cache disque
  }

  // 2. Vérification cache disque local
  if (existsSync(cachedFile)) {
    return { imageUrl: publicUrl, cached: true };
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("GEMINI_NOT_CONFIGURED");
  }

  const ingredientsList =
    ingredients.length > 0
      ? `Show ONLY these exact ingredients clearly visible on the plate: ${ingredients.join(", ")}. Do NOT add any extra ingredients, fruits, or sides that are not in this list.`
      : "";

  const prompt = `Appetizing realistic editorial food photography of "${recipeName}". ${ingredientsList} Served nicely on a clean modern ceramic plate or bowl, bright natural daylight, shallow depth of field, vibrant natural textures, no text, no watermark, 16:9 horizontal framing.`;

  const geminiImageModels = [
    "gemini-2.5-flash-image",
    "gemini-2.0-flash-exp-image-generation",
  ];

  let imageBase64: string | null = null;
  let mimeType = "image/png";
  let lastError = "Aucun modèle d'image disponible";

  for (const model of geminiImageModels) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              responseModalities: ["TEXT", "IMAGE"],
            },
          }),
          signal: AbortSignal.timeout(25000),
        },
      );

      if (!res.ok) {
        lastError = `${model} HTTP ${res.status}`;
        continue;
      }

      const data = (await res.json()) as {
        candidates?: Array<{
          content?: {
            parts?: Array<{
              inlineData?: { mimeType?: string; data?: string };
            }>;
          };
        }>;
      };

      const inline = data.candidates?.[0]?.content?.parts?.find(
        (p) => p.inlineData?.data,
      )?.inlineData;

      if (inline?.data) {
        imageBase64 = inline.data;
        mimeType = inline.mimeType ?? "image/png";
        break;
      }
      lastError = `${model} n'a pas renvoyé d'image`;
    } catch (err) {
      lastError = `${model}: ${(err as Error).message}`;
    }
  }

  if (!imageBase64) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/imagen-3.0-generate-002:predict?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            instances: [{ prompt }],
            parameters: {
              sampleCount: 1,
              aspectRatio: "16:9",
            },
          }),
          signal: AbortSignal.timeout(25000),
        },
      );

      if (res.ok) {
        const data = (await res.json()) as {
          predictions?: Array<{
            bytesBase64Encoded?: string;
            mimeType?: string;
          }>;
        };
        const pred = data.predictions?.[0];
        if (pred?.bytesBase64Encoded) {
          imageBase64 = pred.bytesBase64Encoded;
          mimeType = pred.mimeType ?? "image/png";
        }
      } else {
        lastError = `imagen-3.0 HTTP ${res.status}`;
      }
    } catch (err) {
      lastError = `imagen-3.0: ${(err as Error).message}`;
    }
  }

  if (!imageBase64) {
    throw new Error(lastError);
  }

  const dataUrl = `data:${mimeType};base64,${imageBase64}`;

  // 3. Sauvegarde permanente en base PostgreSQL (1 seule génération à vie par recette)
  try {
    const db = getDb();
    await db
      .insert(recipePhotos)
      .values({
        recipeId,
        imageDataUrl: dataUrl,
      })
      .onConflictDoNothing();
  } catch {
    // Continue même si la table n'est pas encore poussée
  }

  // 4. Sauvegarde bonus sur disque local (servi en statique ultra-rapide)
  try {
    await mkdir(GENERATED_DIR, { recursive: true });
    await writeFile(cachedFile, Buffer.from(imageBase64, "base64"));
    return { imageUrl: publicUrl, cached: false };
  } catch {
    return { imageUrl: dataUrl, cached: false };
  }
}

/**
 * Génère une photo culinaire réaliste 1 seule fois par recette dès qu'elle apparaît,
 * puis la sauvegarde définitivement en base PostgreSQL (et sur disque en local).
 */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Payload JSON invalide." }, { status: 400 });
  }

  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Paramètres recette invalides." },
      { status: 400 },
    );
  }

  const { recipeId } = parsed.data;
  let promise = inFlightGenerations.get(recipeId);
  if (!promise) {
    promise = generateAndPersistPhoto(parsed.data).finally(() => {
      inFlightGenerations.delete(recipeId);
    });
    inFlightGenerations.set(recipeId, promise);
  }

  try {
    const result = await promise;
    return NextResponse.json(result);
  } catch (err) {
    const message = (err as Error).message;
    if (message === "GEMINI_NOT_CONFIGURED") {
      return NextResponse.json(
        { error: "GEMINI_NOT_CONFIGURED", message: "Clé Gemini manquante." },
        { status: 503 },
      );
    }
    return NextResponse.json(
      { error: "IMAGE_GENERATION_FAILED", message },
      { status: 502 },
    );
  }
}
