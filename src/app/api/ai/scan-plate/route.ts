import { NextResponse } from "next/server";
import { z } from "zod";
import {
  NUTRIENT_KEYS,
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

const aiPlateSchema = z.object({
  dishTitle: z.string().min(1),
  notes: z.string().default(""),
  items: z
    .array(
      z.object({
        name: z.string().min(1),
        estimatedGrams: z.number().positive(),
        confidence: z.enum(["high", "medium", "low"]).default("medium"),
        nutritionPer100g: z.record(z.string(), z.number().min(0).nullable()),
      }),
    )
    .min(1)
    .max(15),
});

/**
 * Analyse une photo d'assiette via Gemini 2.5 Flash Vision et retourne
 * la liste structurée des aliments détectés, grammages estimés et profils nutritionnels.
 */
export async function POST(request: Request) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      {
        error: "GEMINI_NOT_CONFIGURED",
        message:
          "Ajoute GEMINI_API_KEY dans .env.local pour activer l'analyse photo d'assiette par Gemini Vision.",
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

  const prompt = `Tu es un diététicien-nutritionniste expert (référentiels ANSES Ciqual et USDA).
Analyse cette photo de repas / d'assiette et identifie chaque aliment visible séparément (viande, féculent, légumes, sauce, huile, boisson, etc.).

Pour chaque aliment détecté, estime de façon réaliste :
- son nom précis en français
- son grammage estimé dans l'assiette (estimatedGrams)
- son profil nutritionnel pour 100g (calories en kcal, protein/carbs/sugars/fiber/fat/saturatedFat/omega3 en g, sodium/potassium/calcium/magnesium/iron/zinc/vitaminC en mg, vitaminA/vitaminB9/vitaminB12/vitaminD/vitaminK en µg).

Réponds UNIQUEMENT en JSON valide :
{
  "dishTitle": "Titre court du repas",
  "notes": "Brève remarque sur l'estimation (ex: sauce/huile estimée)",
  "items": [
    {
      "name": "Blanc de poulet grillé",
      "estimatedGrams": 150,
      "confidence": "high",
      "nutritionPer100g": {
        "calories": 165,
        "protein": 31,
        "carbs": 0,
        "sugars": 0,
        "fiber": 0,
        "fat": 3.6,
        "saturatedFat": 1.0,
        "sodium": 74
      }
    }
  ]
}`;

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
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
            temperature: 0.2,
          },
        }),
        signal: AbortSignal.timeout(25000),
      },
    );

    if (!res.ok) {
      return NextResponse.json(
        { error: `Erreur API Gemini Vision (HTTP ${res.status}).` },
        { status: 502 },
      );
    }

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      return NextResponse.json(
        { error: "Réponse vide de Gemini Vision." },
        { status: 502 },
      );
    }

    const validated = aiPlateSchema.safeParse(JSON.parse(rawText));
    if (!validated.success) {
      return NextResponse.json(
        { error: "Impossible d'interpréter l'analyse de l'assiette." },
        { status: 502 },
      );
    }

    const payload: PlateScanResponse = {
      dishTitle: validated.data.dishTitle,
      notes: validated.data.notes,
      items: validated.data.items.map((item) => {
        const profile: FoodNutritionPer100g = emptyFoodNutrition();
        for (const key of NUTRIENT_KEYS) {
          const val = item.nutritionPer100g[key];
          if (typeof val === "number" && Number.isFinite(val) && val >= 0) {
            profile[key] = val;
          }
        }
        return {
          id: crypto.randomUUID(),
          name: item.name,
          estimatedGrams: Math.round(item.estimatedGrams),
          confidence: item.confidence,
          nutritionPer100g: profile,
        };
      }),
    };

    return NextResponse.json(payload);
  } catch {
    return NextResponse.json(
      { error: "Erreur réseau lors de l'analyse photo." },
      { status: 502 },
    );
  }
}
