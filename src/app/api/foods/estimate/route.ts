import { NextResponse } from "next/server";
import { z } from "zod";
import { guardApiRequest, readJsonBodyWithLimit } from "@/lib/security";
import type { FoodItem } from "@/modules/foods";
import { emptyFoodNutrition } from "@/modules/nutrition";

const requestSchema = z.object({
  query: z.string().trim().min(2).max(160),
});

const aiResponseSchema = z.object({
  name: z.string().min(1),
  brand: z.string().nullable().optional(),
  category: z.string().nullable().optional(),
  baseUnit: z.enum(["g", "ml"]).default("g"),
  defaultServingGrams: z.number().positive(),
  defaultServingLabel: z.string().min(1),
  nutritionPer100g: z.record(z.string(), z.number().min(0).nullable()),
});

/**
 * Estimation nutritionnelle universelle par IA (Gemini) pour n'importe quel plat,
 * menu fast-food ou recette de restaurant non présent dans les catalogues fixes.
 */
export async function POST(request: Request) {
  const guard = await guardApiRequest(request, {
    bucket: "foods:estimate",
    rateLimit: { max: 25, windowMs: 60_000 },
    requireAuth: true,
    checkCsrf: true,
    requireOriginInProd: true,
  });
  if (!guard.ok) return guard.response;

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      {
        error: "GEMINI_NOT_CONFIGURED",
        message:
          "Ajoute GEMINI_API_KEY dans .env.local pour activer l'estimation IA universelle de n'importe quel plat ou fast-food.",
      },
      { status: 503 },
    );
  }

  const bodyRes = await readJsonBodyWithLimit(request, 128 * 1024);
  if (!bodyRes.ok) return bodyRes.response;

  const parsedInput = requestSchema.safeParse(bodyRes.data);
  if (!parsedInput.success) {
    return NextResponse.json(
      { error: "Indique un nom d'aliment ou de plat (2 caractères minimum)." },
      { status: 400 },
    );
  }

  const prompt = `Tu es un diététicien-nutritionniste expert (référentiels ANSES Ciqual, USDA et tables officielles fast-food France).
Estime le profil nutritionnel précis pour 100g (ou 100ml pour une boisson) de l'aliment ou plat suivant : "${parsedInput.data.query}".

Réponds UNIQUEMENT en JSON valide respectant strictement cette structure :
{
  "name": "Nom clair en français",
  "brand": "Enseigne ou Restaurant ou null",
  "category": "Catégorie courte",
  "baseUnit": "g" ou "ml",
  "defaultServingGrams": nombre (poids réaliste d'une portion standard en g ou ml),
  "defaultServingLabel": "ex: 1 burger (250 g)",
  "nutritionPer100g": {
    "calories": kcal,
    "protein": g,
    "carbs": g,
    "sugars": g,
    "fiber": g,
    "fat": g,
    "saturatedFat": g,
    "monounsaturatedFat": g ou null,
    "polyunsaturatedFat": g ou null,
    "omega3": g ou null,
    "cholesterol": mg ou null,
    "sodium": mg,
    "potassium": mg ou null,
    "calcium": mg ou null,
    "magnesium": mg ou null,
    "iron": mg ou null,
    "zinc": mg ou null,
    "vitaminA": µg ou null,
    "vitaminB12": µg ou null,
    "vitaminC": mg ou null,
    "vitaminD": µg ou null
  }
}`;

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.2,
          },
        }),
        signal: AbortSignal.timeout(15000),
      },
    );

    if (!res.ok) {
      return NextResponse.json(
        { error: `Erreur API Gemini (HTTP ${res.status}).` },
        { status: 502 },
      );
    }

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      return NextResponse.json(
        { error: "Réponse vide de l'IA." },
        { status: 502 },
      );
    }

    const parsedAi = aiResponseSchema.safeParse(JSON.parse(rawText));
    if (!parsedAi.success) {
      return NextResponse.json(
        { error: "Format nutritionnel IA invalide." },
        { status: 502 },
      );
    }

    const base = emptyFoodNutrition();
    for (const key of Object.keys(base) as Array<keyof typeof base>) {
      const val = parsedAi.data.nutritionPer100g[key];
      if (typeof val === "number" && Number.isFinite(val) && val >= 0) {
        base[key] = val;
      }
    }

    const food: FoodItem = {
      id: `ai:${crypto.randomUUID()}`,
      source: "ai_estimated",
      name: parsedAi.data.name,
      brand: parsedAi.data.brand ?? "Estimation IA",
      category: parsedAi.data.category ?? "Plat / Restauration",
      baseUnit: parsedAi.data.baseUnit,
      defaultServingGrams: parsedAi.data.defaultServingGrams,
      defaultServingLabel: parsedAi.data.defaultServingLabel,
      nutritionPer100g: base,
    };

    return NextResponse.json({ food });
  } catch {
    return NextResponse.json(
      { error: "Impossible de joindre l'API Gemini pour le moment." },
      { status: 502 },
    );
  }
}
