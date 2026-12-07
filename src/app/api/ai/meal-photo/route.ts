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
 * Génère une photo culinaire réaliste correspondant EXACTEMENT au plat proposé.
 * Cache permanent sur disque (`public/meals/generated/<recipeId>.png`) afin de
 * ne jamais consommer de tokens une seconde fois pour le même plat.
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
        message:
          "Ajoute GEMINI_API_KEY dans .env.local pour générer automatiquement une photo IA dédiée à chaque plat du jour.",
      },
      { status: 503 },
    );
  }

  const ingredientsText =
    ingredients.length > 0
      ? ` Exact visible ingredients on the plate: ${ingredients.join(", ")}.`
      : "";

  const prompt = `Mouth-watering, realistic editorial food photography of "${recipeName}".${ingredientsText} Plated beautifully on a clean ceramic dish, bright natural daylight, crisp focus, vibrant fresh textures that make you want to cook it yourself, no text, no watermark, 16:9 landscape framing.`;

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseModalities: ["IMAGE"],
          },
        }),
        signal: AbortSignal.timeout(25000),
      },
    );

    if (!res.ok) {
      return NextResponse.json(
        { error: `Impossible de générer l'image (HTTP ${res.status}).` },
        { status: 502 },
      );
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

    const part = data.candidates?.[0]?.content?.parts?.find(
      (p) => p.inlineData?.data,
    );

    if (!part?.inlineData?.data) {
      return NextResponse.json(
        { error: "Aucune image retournée par l'IA." },
        { status: 502 },
      );
    }

    const mimeType = part.inlineData.mimeType ?? "image/png";
    const dataUrl = `data:${mimeType};base64,${part.inlineData.data}`;

    // Sauvegarde permanente sur disque en local (en serverless Vercel, le FS est en lecture seule -> retour dataUrl)
    try {
      await mkdir(GENERATED_DIR, { recursive: true });
      await writeFile(cachedFile, Buffer.from(part.inlineData.data, "base64"));
      return NextResponse.json({ imageUrl: publicUrl, cached: false });
    } catch {
      return NextResponse.json({ imageUrl: dataUrl, cached: false });
    }
  } catch {
    return NextResponse.json(
      { error: "Erreur réseau lors de la génération de l'image." },
      { status: 502 },
    );
  }
}
