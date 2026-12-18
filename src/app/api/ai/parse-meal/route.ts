import { NextResponse } from "next/server";
import { z } from "zod";
import { guardApiRequest, readJsonBodyWithLimit } from "@/lib/security";
import {
  searchCiqualCatalog,
  searchFastFoodCatalog,
  searchOpenFoodFacts,
  searchSupermarketCatalog,
  type FoodItem,
} from "@/modules/foods";
import { emptyFoodNutrition } from "@/modules/nutrition";

const requestSchema = z
  .object({
    text: z.string().trim().min(2).max(400).optional(),
    audioBase64: z.string().min(100).max(4_000_000).optional(),
    mimeType: z.string().trim().max(80).optional(),
  })
  .refine((d) => Boolean(d.text || d.audioBase64), {
    message: "Enregistrement vocal ou texte requis.",
  });

const aiParsedMealSchema = z.object({
  transcript: z.string().optional().nullable(),
  mealType: z
    .enum(["breakfast", "lunch", "dinner", "snack"])
    .nullable()
    .optional(),
  items: z
    .array(
      z.object({
        searchQuery: z.string().min(1),
        displayName: z.string().min(1),
        quantityGrams: z.coerce.number().positive(),
        fallbackPer100g: z.object({
          calories: z.coerce.number().min(0),
          protein: z.coerce.number().min(0),
          carbs: z.coerce.number().min(0),
          fat: z.coerce.number().min(0),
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

  const market = searchSupermarketCatalog(item.searchQuery, 1)[0];
  if (market) {
    return {
      id: crypto.randomUUID(),
      food: market,
      quantityGrams: Math.round(item.quantityGrams),
      matchedSource: market.brand ?? "Supermarché",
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
  const guard = await guardApiRequest(request, {
    bucket: "ai:parse-meal",
    rateLimit: { max: 20, windowMs: 60_000 },
    requireAuth: true,
    checkCsrf: true,
    requireOriginInProd: true,
  });
  if (!guard.ok) return guard.response;

  const bodyRes = await readJsonBodyWithLimit(request, 4.5 * 1024 * 1024);
  if (!bodyRes.ok) return bodyRes.response;

  const parsed = requestSchema.safeParse(bodyRes.data);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Décris ton repas (au moins 2 caractères)." },
      { status: 400 },
    );
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const isAudio = Boolean(parsed.data.audioBase64);

  if (apiKey) {
    const prompt = isAudio
      ? `Tu es l'assistant vocal alimentaire d'EatScanAI (façon Siri).
Écoute cet enregistrement vocal en français, transcris exactement ce que l'utilisateur a dit dans "transcript", puis extrais chaque aliment ou boisson mentionné avec son grammage réaliste (en g ou ml : ex. 1 œuf = 60g, 1 banane = 120g, 1 Big Mac = 219g, 1 canette = 330ml, 1 pomme = 150g).
Si un moment de la journée est mentionné ("ce matin", "midi", "ce soir", "goûter"), indique mealType ("breakfast" | "lunch" | "dinner" | "snack"), sinon null.

Réponds UNIQUEMENT en JSON valide sans markdown :
{
  "transcript": "Transcription exacte en français de ce que l'utilisateur a dit",
  "mealType": "breakfast" | "lunch" | "dinner" | "snack" | null,
  "items": [
    {
      "searchQuery": "mot-clé court pour chercher en base (ex: Big Mac, oeuf, flocons avoine, coca zero)",
      "displayName": "Nom propre en français",
      "quantityGrams": 150,
      "fallbackPer100g": { "calories": 150, "protein": 10, "carbs": 15, "fat": 5 }
    }
  ]
}`
      : `Tu es un agent d'extraction alimentaire pour EatScanAI.
Analyse cette phrase de l'utilisateur en français : "${parsed.data.text}"

Extrais chaque aliment ou boisson mentionné avec son grammage réaliste (en g ou ml : ex. 1 œuf = 60g, 1 banane = 120g, 1 Big Mac = 219g, 1 canette = 330ml, 1 pomme = 150g).
Si un moment de la journée est mentionné ("ce matin", "midi", "ce soir", "goûter"), indique mealType ("breakfast" | "lunch" | "dinner" | "snack"), sinon null.

Réponds UNIQUEMENT en JSON valide sans markdown :
{
  "transcript": "${parsed.data.text}",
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

    const cleanMime = (parsed.data.mimeType ?? "audio/mp4")
      .split(";")[0]!
      .trim();

    const parts: Array<
      { text: string } | { inlineData: { mimeType: string; data: string } }
    > = isAudio
      ? [
          {
            inlineData: {
              mimeType: cleanMime || "audio/mp4",
              data: parsed.data.audioBase64!,
            },
          },
          { text: prompt },
        ]
      : [{ text: prompt }];

    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts }],
            generationConfig: {
              responseMimeType: "application/json",
              temperature: 0.1,
            },
          }),
          signal: AbortSignal.timeout(22000),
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
          const cleaned = rawText
            .trim()
            .replace(/^```(?:json)?\s*/i, "")
            .replace(/```$/i, "")
            .trim();
          const validated = aiParsedMealSchema.safeParse(JSON.parse(cleaned));
          if (validated.success) {
            const resolved = await Promise.all(
              validated.data.items.map(resolveExtractedFood),
            );
            return NextResponse.json({
              engine: "gemini",
              transcript: validated.data.transcript ?? parsed.data.text ?? null,
              mealType: validated.data.mealType ?? null,
              items: resolved,
            });
          }
        }
      }
    } catch {
      // Fallback parseur local ci-dessous si texte
    }
  }

  if (!parsed.data.text) {
    return NextResponse.json(
      {
        error:
          "Je n'ai pas réussi à comprendre l'audio. Parle bien distinctement près du micro et réessaie.",
      },
      { status: 422 },
    );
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
    const market = !ff ? searchSupermarketCatalog(query, 1)[0] : undefined;
    const ciqual = !ff && !market ? searchCiqualCatalog(query, 1)[0] : undefined;
    const match = ff ?? market ?? ciqual;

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
        matchedSource: ff
          ? (ff.brand ?? "Fast-food")
          : market
            ? (market.brand ?? "Supermarché")
            : "Ciqual",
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
