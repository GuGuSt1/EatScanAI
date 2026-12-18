import { NextResponse } from "next/server";
import { z } from "zod";
import { guardApiRequest, readJsonBodyWithLimit } from "@/lib/security";
import { RECIPES_CATALOG } from "@/modules/recipes/catalog";

const requestSchema = z.object({
  remainingCalories: z.number(),
  remainingProtein: z.number(),
  remainingCarbs: z.number(),
  remainingFat: z.number(),
  mealType: z.enum(["breakfast", "lunch", "dinner", "snack"]),
  dietaryPreferences: z.array(z.string()).default(["omnivore"]),
});

const aiSuggestSchema = z.object({
  summary: z.string().min(1),
  suggestions: z
    .array(
      z.object({
        recipeId: z.string(),
        scaleFactor: z.number().min(0.4).max(1.8),
        reason: z.string().min(1),
      }),
    )
    .min(1)
    .max(3),
});

/**
 * Agent #2 : "Que manger pour finir ma journée ?"
 * Propose les 2 meilleures recettes ajustées au gramme près selon les macros restantes.
 */
export async function POST(request: Request) {
  const guard = await guardApiRequest(request, {
    bucket: "ai:suggest-meal",
    rateLimit: { max: 25, windowMs: 60_000 },
    requireAuth: true,
    checkCsrf: true,
    requireOriginInProd: true,
  });
  if (!guard.ok) return guard.response;

  const bodyRes = await readJsonBodyWithLimit(request, 128 * 1024);
  if (!bodyRes.ok) return bodyRes.response;

  const parsed = requestSchema.safeParse(bodyRes.data);
  if (!parsed.success) {
    return NextResponse.json({ error: "Paramètres invalides." }, { status: 400 });
  }

  const {
    remainingCalories,
    remainingProtein,
    remainingCarbs,
    remainingFat,
    mealType,
    dietaryPreferences,
  } = parsed.data;

  const targetKcal = Math.max(150, remainingCalories);
  const isVegan = dietaryPreferences.includes("vegan");
  const isVegetarian = isVegan || dietaryPreferences.includes("vegetarian");

  const pool = RECIPES_CATALOG.filter((r) => {
    if (isVegan && !r.tags.includes("Végan")) return false;
    if (
      isVegetarian &&
      !r.tags.includes("Végétarien") &&
      !r.tags.includes("Végan")
    ) {
      return false;
    }
    return r.mealType === mealType;
  });

  const candidates = pool.length >= 2 ? pool : RECIPES_CATALOG.filter((r) => r.mealType === mealType);

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (apiKey) {
    const compact = candidates.map((r) => ({
      id: r.id,
      name: r.name,
      kcal: r.totalNutrition.calories,
      p: r.totalNutrition.protein,
      c: r.totalNutrition.carbs,
      f: r.totalNutrition.fat,
    }));

    const prompt = `Tu es un coach nutritionnel EatScanAI.
L'utilisateur veut savoir quoi manger pour son repas (${mealType}).
Il lui reste aujourd'hui : ${Math.round(remainingCalories)} kcal, ${Math.round(remainingProtein)} g protéines, ${Math.round(remainingCarbs)} g glucides, ${Math.round(remainingFat)} g lipides.

Choisis les 2 meilleures recettes parmi : ${JSON.stringify(compact)}
Calcule un scaleFactor (0.5 à 1.5) pour que le repas colle au mieux aux calories & protéines restantes.

Réponds UNIQUEMENT en JSON valide :
{
  "summary": "1 phrase d'analyse des macros restantes",
  "suggestions": [
    { "recipeId": "...", "scaleFactor": 1.0, "reason": "Pourquoi ce plat complète parfaitement la journée" }
  ]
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
              temperature: 0.3,
            },
          }),
          signal: AbortSignal.timeout(12000),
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
          const validated = aiSuggestSchema.safeParse(JSON.parse(rawText));
          if (validated.success) {
            const validIds = new Set(candidates.map((c) => c.id));
            const clean = validated.data.suggestions.filter((s) =>
              validIds.has(s.recipeId),
            );
            if (clean.length > 0) {
              return NextResponse.json({
                engine: "gemini",
                summary: validated.data.summary,
                suggestions: clean.slice(0, 2),
              });
            }
          }
        }
      }
    } catch {
      // Fallback déterministe ci-dessous
    }
  }

  // Fallback déterministe : trie par proximité calories + protéines restantes
  const ranked = [...candidates].sort((a, b) => {
    const scoreA =
      Math.abs(a.totalNutrition.calories - targetKcal) +
      Math.abs(a.totalNutrition.protein - Math.max(0, remainingProtein)) * 4;
    const scoreB =
      Math.abs(b.totalNutrition.calories - targetKcal) +
      Math.abs(b.totalNutrition.protein - Math.max(0, remainingProtein)) * 4;
    return scoreA - scoreB;
  });

  const top2 = ranked.slice(0, 2).map((r) => {
    const scale = Math.max(
      0.5,
      Math.min(
        1.5,
        Math.round((targetKcal / Math.max(1, r.totalNutrition.calories)) * 20) /
          20,
      ),
    );
    return {
      recipeId: r.id,
      scaleFactor: scale,
      reason: `Calibré à ${Math.round(r.totalNutrition.calories * scale)} kcal et ${Math.round(r.totalNutrition.protein * scale)} g de protéines pour boucler ta journée.`,
    };
  });

  return NextResponse.json({
    engine: "local",
    summary: `Il te reste ${Math.max(0, Math.round(remainingCalories))} kcal et ${Math.max(0, Math.round(remainingProtein))} g de protéines à couvrir.`,
    suggestions: top2,
  });
}
