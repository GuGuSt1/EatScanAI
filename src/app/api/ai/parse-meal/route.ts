import { NextResponse } from "next/server";
import { z } from "zod";
import {
  searchCiqualCatalog,
  searchFastFoodCatalog,
  searchOpenFoodFacts,
  type FoodItem,
} from "@/modules/foods";
import { emptyFoodNutrition } from "@/modules/nutrition";

const requestSchema = z.object({
  text: z.string().trim().min(2).max(400),
});

const aiParsedMealSchema = z.object({
  mealType: z
    .enum(["breakfast", "lunch", "dinner", "snack"])
    .nullable()
    .optional(),
  items: z
    .array(
      z.object({
        searchQuery: z.string().min(1),
        displayName: z.string().min(1),
        quantityGrams: z.number().positive(),
        fallbackPer100g: z.object({
          calories: z.number().min(0),
          protein: z.number().min(0),
          carbs: z.number().min(0),
          fat: z.number().min(0),
        }),
      }),
    )
    .min(1)
    .max(12),
});

export interface ParsedMealResolvedItem {
  id: string;
  food: FoodItem;
  quantityGrams: number;
  matchedSource: string;
}

/**
 * Résout un aliment extrait du langage naturel vers nos catalogues vérifiés
 * (Fast-Food -> Ciqual -> Open Food Facts -> estimation IA).
 */
async function resolveExtractedFood(item: {
  searchQuery: string;
  displayName: string;
  quantityGrams: number;
  fallbackPer100g: {
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
  };
}): Promise<ParsedMealResolvedItem> {
  const ff = searchFastFoodCatalog(item.searchQuery, 1)[0];
  if (ff) {
    return {
      id: crypto.randomUUID(),
      food: ff,
      quantityGrams: Math.round(item.quantityGrams),
      matchedSource: ff.brand ?? "Fast-food",
    };
  }

  const ciqual = searchCiqualCatalog(item.searchQuery, 1)[0];
  if (ciqual) {
    return {
      id: crypto.randomUUID(),
      food: ciqual,
      quantityGrams: Math.round(item.quantityGrams),
      matchedSource: "Ciqual",
    };
  }

  try {
    const off = (await searchOpenFoodFacts(item.searchQuery, 1))[0];
    if (off) {
      return {
        id: crypto.randomUUID(),
        food: off,
        quantityGrams: Math.round(item.quantityGrams),
        matchedSource: "Open Food Facts",
      };
    }
  } catch {
    // Fallback estimation IA
  }

  return {
    id: crypto.randomUUID(),
    food: {
      id: `ai-nl:${crypto.randomUUID()}`,
      source: "ai_estimated",
      name: item.displayName,
      brand: "Saisie IA",
      category: "Estimation IA",
      baseUnit: "g",
      defaultServingGrams: Math.round(item.quantityGrams),
      defaultServingLabel: `${Math.round(item.quantityGrams)} g`,
      nutritionPer100g: {
        ...emptyFoodNutrition(),
        calories: item.fallbackPer100g.calories,
        protein: item.fallbackPer100g.protein,
        carbs: item.fallbackPer100g.carbs,
        fat: item.fallbackPer100g.fat,
      },
    },
    quantityGrams: Math.round(item.quantityGrams),
    matchedSource: "Estimation IA",
  };
}

/**
 * Agent #3 : Saisie rapide en langage naturel / dictée vocale iPhone.
 * Découpe une phrase ("2 œufs, 60g avoine et un Big Mac") et résout chaque aliment.
 */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON invalide." }, { status: 400 });
  }

  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Décris ton repas (au moins 2 caractères)." },
      { status: 400 },
    );
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();

  if (apiKey) {
    const prompt = `Tu es un agent d'extraction alimentaire pour EatScanAI.
Analyse cette phrase de l'utilisateur en français : "${parsed.data.text}"

Extrais chaque aliment ou boisson mentionné avec son grammage réaliste (en g ou ml : ex. 1 œuf = 60g, 1 banane = 120g, 1 Big Mac = 219g, 1 canette = 330ml, 1 pomme = 150g).
Si un moment de la journée est mentionné ("ce matin", "midi", "ce soir", "goûter"), indique mealType ("breakfast" | "lunch" | "dinner" | "snack"), sinon null.

Réponds UNIQUEMENT en JSON valide :
{
  "mealType": "breakfast" | "lunch" | "dinner" | "snack" | null,
  "items": [
    {
      "searchQuery": "mot-clé court pour chercher en base (ex: Big Mac, oeuf, flocons avoine, coca zero)",
      "displayName": "Nom propre en français",
      "quantityGrams": 150,
      "fallbackPer100g": { "calories": 150, "protein": 10, "carbs": 15, "fat": 5 }
    }
  ]
}`;

    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              responseMimeType: "application/json",
              temperature: 0.1,
            },
          }),
          signal: AbortSignal.timeout(15000),
        },
      );

      if (res.ok) {
        const data = (await res.json()) as {
          candidates?: Array<{
            content?: { parts?: Array<{ text?: string }> };
          }>;
        };
        const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (rawText) {
          const validated = aiParsedMealSchema.safeParse(JSON.parse(rawText));
          if (validated.success) {
            const resolved = await Promise.all(
              validated.data.items.map(resolveExtractedFood),
            );
            return NextResponse.json({
              engine: "gemini",
              mealType: validated.data.mealType ?? null,
              items: resolved,
            });
          }
        }
      }
    } catch {
      // Fallback parseur local ci-dessous
    }
  }

  // Fallback parseur local simple (sépare par virgules / "et" / "+")
  const chunks = parsed.data.text
    .split(/,|;|\+| et /i)
    .map((c) => c.trim())
    .filter((c) => c.length >= 2);

  const items: ParsedMealResolvedItem[] = [];
  for (const chunk of chunks.slice(0, 8)) {
    const qtyMatch = chunk.match(/(\d+(?:[.,]\d+)?)\s*(g|gr|ml|cl)?/i);
    const cleanedName = chunk
      .replace(/(\d+(?:[.,]\d+)?)\s*(g|gr|ml|cl)?/gi, "")
      .replace(/\b(de|du|des|un|une|le|la|les|d')\b/gi, " ")
      .trim();

    const query = cleanedName || chunk;
    const ff = searchFastFoodCatalog(query, 1)[0];
    const ciqual = !ff ? searchCiqualCatalog(query, 1)[0] : undefined;
    const match = ff ?? ciqual;

    if (match) {
      let qty = match.defaultServingGrams;
      if (qtyMatch) {
        const num = Number.parseFloat(qtyMatch[1]!.replace(",", "."));
        const unit = qtyMatch[2]?.toLowerCase();
        if (unit === "g" || unit === "gr" || unit === "ml") {
          qty = num;
        } else if (unit === "cl") {
          qty = num * 10;
        } else if (num > 0 && num <= 10) {
          qty = num * match.defaultServingGrams;
        }
      }
      items.push({
        id: crypto.randomUUID(),
        food: match,
        quantityGrams: Math.round(qty),
        matchedSource: ff ? (ff.brand ?? "Fast-food") : "Ciqual",
      });
    }
  }

  if (items.length === 0) {
    return NextResponse.json(
      {
        error:
          "Aucun aliment reconnu. Essaie par exemple : '150g poulet, 180g riz basmati et 1 pomme'.",
      },
      { status: 404 },
    );
  }

  return NextResponse.json({
    engine: "local",
    mealType: null,
    items,
  });
}
