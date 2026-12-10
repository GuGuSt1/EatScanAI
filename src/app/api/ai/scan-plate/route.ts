import { NextResponse } from "next/server";
import { z } from "zod";
import {
  searchCiqualCatalog,
  searchFastFoodCatalog,
  searchSupermarketCatalog,
} from "@/modules/foods";
import {
  emptyFoodNutrition,
  type FoodNutritionPer100g,
} from "@/modules/nutrition";
import type { PlateScanResponse } from "@/modules/scanner/types";

const requestSchema = z.object({
  imageBase64: z.string().min(100),
  mimeType: z
    .enum(["image/jpeg", "image/png", "image/webp"])
    .default("image/jpeg"),
});

// Format JSON ultra-compact pour diviser par ~8 les tokens en sortie
const compactPlateSchema = z.object({
  t: z.string().min(1),
  n: z.string().optional().default(""),
  i: z
    .array(
      z.object({
        n: z.string().min(1),
        g: z.coerce.number().positive(),
        c: z.enum(["h", "m", "l"]).optional().default("m"),
        m: z.tuple([
          z.coerce.number().min(0),
          z.coerce.number().min(0),
          z.coerce.number().min(0),
          z.coerce.number().min(0),
        ]),
      }),
    )
    .min(1)
    .max(12),
});

function resolveNutritionLocally(
  name: string,
  fallbackMacros: [number, number, number, number],
): FoodNutritionPer100g {
  // 0 token : on récupère les 38 nutriments vérifiés depuis nos catalogues locaux Fast-Food / Supermarché / Ciqual
  const ff = searchFastFoodCatalog(name, 1)[0];
  if (ff) return { ...ff.nutritionPer100g };

  const market = searchSupermarketCatalog(name, 1)[0];
  if (market) return { ...market.nutritionPer100g };

  const ciqual = searchCiqualCatalog(name, 1)[0];
  if (ciqual) return { ...ciqual.nutritionPer100g };

  const [calories, protein, carbs, fat] = fallbackMacros;
  return {
    ...emptyFoodNutrition(),
    calories: Math.round(calories),
    protein: Math.round(protein * 10) / 10,
    carbs: Math.round(carbs * 10) / 10,
    fat: Math.round(fat * 10) / 10,
  };
}

/**
 * Analyse une photo d'assiette en mode ultra-économe en tokens (~85% d'économie) :
 * - Photo 512px (1 seule tuile = ~258 tokens)
 * - Modèle gemini-3.5-flash-lite (le moins cher et le plus rapide)
 * - Sortie JSON ultra-compacte (nom + grammes + 4 macros fallback)
 * - Enrichissement des 38 nutriments en local via Ciqual / Fast-Food (0 token)
 */
export async function POST(request: Request) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      {
        error: "GEMINI_NOT_CONFIGURED",
        message: "Clé API Gemini manquante.",
      },
      { status: 503 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Payload JSON invalide." }, { status: 400 });
  }

  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Image manquante ou format non pris en charge." },
      { status: 400 },
    );
  }

  // Prompt ultra-court (~55 tokens)
  const prompt = `Identifie chaque aliment visible sur la photo en français.
JSON strict uniquement:
{"t":"Titre court","n":"Remarque courte","i":[{"n":"Nom aliment","g":150,"c":"h|m|l","m":[kcal100g,prot100g,gluc100g,lip100g]}]}`;

  const models = ["gemini-3.5-flash-lite", "gemini-3.5-flash"];
  let lastStatus = 502;

  for (const model of models) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  { text: prompt },
                  {
                    inlineData: {
                      mimeType: parsed.data.mimeType,
                      data: parsed.data.imageBase64,
                    },
                  },
                ],
              },
            ],
            generationConfig: {
              responseMimeType: "application/json",
              temperature: 0.1,
              maxOutputTokens: 450,
            },
          }),
          signal: AbortSignal.timeout(20000),
        },
      );

      if (!res.ok) {
        lastStatus = res.status;
        continue;
      }

      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawText) continue;

      const cleaned = rawText
        .trim()
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/```$/i, "")
        .trim();

      const validated = compactPlateSchema.safeParse(JSON.parse(cleaned));
      if (!validated.success) continue;

      const confMap = {
        h: "high",
        m: "medium",
        l: "low",
      } as const;

      const payload: PlateScanResponse = {
        dishTitle: validated.data.t,
        notes: validated.data.n,
        items: validated.data.i.map((item) => ({
          id: crypto.randomUUID(),
          name: item.n,
          estimatedGrams: Math.round(item.g),
          confidence: confMap[item.c],
          nutritionPer100g: resolveNutritionLocally(item.n, item.m),
        })),
      };

      return NextResponse.json(payload);
    } catch {
      // Tente le modèle suivant
    }
  }

  return NextResponse.json(
    { error: `Impossible d'analyser cette photo (HTTP ${lastStatus}).` },
    { status: 502 },
  );
}
