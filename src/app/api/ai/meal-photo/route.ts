import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { z } from "zod";

const requestSchema = z.object({
  recipeId: z
    .string()
    .trim()
    .regex(/^[a-z0-9-]+$/i, "ID recette invalide"),
  recipeName: z.string().trim().min(2).max(150),
  ingredients: z.array(z.string()).max(12).default([]),
});

const GENERATED_DIR = path.join(process.cwd(), "public", "meals", "generated");

/**
 * Génère une photo culinaire réaliste représentant EXACTEMENT les ingrédients de la recette.
 * Cache permanent sur disque (`public/meals/generated/<recipeId>.png`) pour ne jamais
 * dépenser de tokens une seconde fois pour le même plat.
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
    return NextResponse.json({ error: "Paramètres recette invalides." }, { status: 400 });
  }

  const { recipeId, recipeName, ingredients } = parsed.data;
  const cachedFile = path.join(GENERATED_DIR, `${recipeId}.png`);
  const publicUrl = `/meals/generated/${recipeId}.png`;

  // 1. Retour immédiat depuis le cache disque (0 token consommé)
  if (existsSync(cachedFile)) {
    return NextResponse.json({ imageUrl: publicUrl, cached: true });
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      {
        error: "GEMINI_NOT_CONFIGURED",
        message: "GEMINI_API_KEY manquante dans .env.local.",
      },
      { status: 503 },
    );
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

  // 2. Tentative via Gemini Native Image Generation (generateContent)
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

  // 3. Fallback via Imagen 3 (predict) si les modèles Gemini image ne sont pas accessibles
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
    return NextResponse.json(
      { error: "IMAGE_GENERATION_FAILED", message: lastError },
      { status: 502 },
    );
  }

  const dataUrl = `data:${mimeType};base64,${imageBase64}`;

  // Sauvegarde permanente sur disque en local (en serverless Vercel -> dataUrl)
  try {
    await mkdir(GENERATED_DIR, { recursive: true });
    await writeFile(cachedFile, Buffer.from(imageBase64, "base64"));
    return NextResponse.json({ imageUrl: publicUrl, cached: false });
  } catch {
    return NextResponse.json({ imageUrl: dataUrl, cached: false });
  }
}
