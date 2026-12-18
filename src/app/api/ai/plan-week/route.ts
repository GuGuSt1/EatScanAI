import { NextResponse } from "next/server";
import { z } from "zod";
import { guardApiRequest, readJsonBodyWithLimit } from "@/lib/security";
import type { MealType } from "@/modules/diary";
import { RECIPES_CATALOG, type CatalogRecipe } from "@/modules/recipes/catalog";

const requestSchema = z.object({
  weekDates: z.array(z.string()).length(7),
  targetCalories: z.number().positive(),
  targetProteinG: z.number().positive(),
  dietaryPreferences: z.array(z.string()).default(["omnivore"]),
  mealsPerDay: z.number().int().min(2).max(5).default(4),
  favoriteRecipeIds: z.array(z.string()).default([]),
});

const aiPlanSchema = z.object({
  coachNote: z.string().min(1),
  days: z.array(
    z.object({
      date: z.string(),
      meals: z.array(
        z.object({
          mealType: z.enum(["breakfast", "lunch", "dinner", "snack"]),
          recipeId: z.string(),
          scaleFactor: z.number().min(0.5).max(1.8).default(1),
        }),
      ),
    }),
  ),
});

function filterEligibleRecipes(prefs: string[]): CatalogRecipe[] {
  const isVegan = prefs.includes("vegan");
  const isVegetarian = isVegan || prefs.includes("vegetarian");
  const isLowCarb = prefs.includes("low_carb");

  const filtered = RECIPES_CATALOG.filter((r) => {
    if (isVegan && !r.tags.includes("Végan")) return false;
    if (
      isVegetarian &&
      !r.tags.includes("Végétarien") &&
      !r.tags.includes("Végan")
    ) {
      return false;
    }
    if (isLowCarb && r.totalNutrition.carbs > 45) return false;
    return true;
  });

  return filtered.length >= 4 ? filtered : RECIPES_CATALOG;
}

function buildDeterministicWeekPlan(params: {
  weekDates: string[];
  targetCalories: number;
  eligible: CatalogRecipe[];
  mealsPerDay: number;
  favoriteRecipeIds: string[];
}) {
  const { weekDates, targetCalories, eligible, mealsPerDay, favoriteRecipeIds } =
    params;
  const favSet = new Set(favoriteRecipeIds);

  const mealTypes: MealType[] =
    mealsPerDay === 2
      ? ["lunch", "dinner"]
      : mealsPerDay === 3
        ? ["breakfast", "lunch", "dinner"]
        : ["breakfast", "lunch", "dinner", "snack"];

  const days = weekDates.map((date, dayIdx) => {
    const picked = mealTypes
      .map((mealType) => {
        const pool = eligible.filter((r) => r.mealType === mealType);
        const fallbackPool =
          pool.length > 0
            ? pool
            : RECIPES_CATALOG.filter((r) => r.mealType === mealType);
        // Priorise les favoris en tête de pool
        const sorted = [...fallbackPool].sort(
          (a, b) => Number(favSet.has(b.id)) - Number(favSet.has(a.id)),
        );
        const recipe = sorted[dayIdx % sorted.length];
        return recipe ? { mealType, recipe } : null;
      })
      .filter((x): x is { mealType: MealType; recipe: CatalogRecipe } => x !== null);

    const rawDayKcal = picked.reduce(
      (sum, p) => sum + p.recipe.totalNutrition.calories,
      0,
    );
    const scale =
      rawDayKcal > 0
        ? Math.max(0.7, Math.min(1.45, Math.round((targetCalories / rawDayKcal) * 20) / 20))
        : 1;

    return {
      date,
      meals: picked.map((p) => ({
        mealType: p.mealType,
        recipeId: p.recipe.id,
        scaleFactor: scale,
      })),
    };
  });

  return {
    engine: "local" as const,
    coachNote: `Semaine variée générée sur ${mealsPerDay} repas/jour, calibrée autour de ${targetCalories} kcal/jour.`,
    days,
  };
}

/**
 * Agent #1 : Planificateur de Semaine Sur-Mesure calibré sur les objectifs,
 * les préférences alimentaires et les favoris de l'utilisateur.
 */
export async function POST(request: Request) {
  const guard = await guardApiRequest(request, {
    bucket: "ai:plan-week",
    rateLimit: { max: 10, windowMs: 60_000 },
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
    weekDates,
    targetCalories,
    targetProteinG,
    dietaryPreferences,
    mealsPerDay,
    favoriteRecipeIds,
  } = parsed.data;

  const eligible = filterEligibleRecipes(dietaryPreferences);
  const eligibleIds = new Set(eligible.map((r) => r.id));

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (apiKey) {
    const compactCatalog = eligible.map((r) => ({
      id: r.id,
      mealType: r.mealType,
      name: r.name,
      kcal: r.totalNutrition.calories,
      p: r.totalNutrition.protein,
      fav: favoriteRecipeIds.includes(r.id),
    }));

    const prompt = `Tu es un agent nutritionniste planificateur de repas pour EatScanAI.
Crée un plan de 7 jours varié et équilibré pour les dates : ${JSON.stringify(weekDates)}.
Objectif quotidien : ${targetCalories} kcal, ${targetProteinG} g de protéines, ${mealsPerDay} repas/jour.
Préférences : ${dietaryPreferences.join(", ")}.

Choisis UNIQUEMENT parmi ces recettes existantes (privilégie la variété et inclus les favoris fav=true) :
${JSON.stringify(compactCatalog)}

Pour chaque repas, indique un scaleFactor (entre 0.7 et 1.4) pour que le total journalier approche au plus près ${targetCalories} kcal.
Réponds UNIQUEMENT en JSON valide :
{
  "coachNote": "1 phrase de synthèse sur le plan de la semaine",
  "days": [
    {
      "date": "YYYY-MM-DD",
      "meals": [
        { "mealType": "breakfast", "recipeId": "...", "scaleFactor": 1.0 }
      ]
    }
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
              temperature: 0.4,
            },
          }),
          signal: AbortSignal.timeout(18000),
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
          const validated = aiPlanSchema.safeParse(JSON.parse(rawText));
          if (validated.success && validated.data.days.length > 0) {
            const sanitizedDays = validated.data.days.map((d) => ({
              date: d.date,
              meals: d.meals.filter((m) => eligibleIds.has(m.recipeId)),
            }));
            if (sanitizedDays.some((d) => d.meals.length > 0)) {
              return NextResponse.json({
                engine: "gemini",
                coachNote: validated.data.coachNote,
                days: sanitizedDays,
              });
            }
          }
        }
      }
    } catch {
      // Fallback déterministe ci-dessous
    }
  }

  return NextResponse.json(
    buildDeterministicWeekPlan({
      weekDates,
      targetCalories,
      eligible,
      mealsPerDay,
      favoriteRecipeIds,
    }),
  );
}
