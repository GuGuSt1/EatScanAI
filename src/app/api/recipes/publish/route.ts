import { NextResponse } from "next/server";
import { z } from "zod";
import { communityRecipes, getDb } from "@/db";
import { isDatabaseConfigured } from "@/lib/env";
import {
  guardApiRequest,
  isSafeImageUrl,
  readJsonBodyWithLimit,
} from "@/lib/security";
import type { FoodItem } from "@/modules/foods";
import { emptyFoodNutrition, scaleNutrition } from "@/modules/nutrition";
import { reviewRecipeForPublication } from "@/modules/recipes/ai-reviewer";
import { generateOrQueueRecipePhoto } from "@/modules/recipes/photo-generator";
import { saveUploadedRecipePhoto } from "@/modules/recipes/photo-storage";
import {
  buildSavedRecipe,
  type RecipeIngredient,
} from "@/modules/recipes/types";

const publishedFoodSchema = z.object({
  id: z.string().trim().min(1).max(160),
  source: z.enum([
    "ciqual",
    "fastfood",
    "openfoodfacts",
    "custom",
    "ai_estimated",
  ]),
  externalId: z.string().max(120).nullable().optional(),
  barcode: z.string().max(40).nullable().optional(),
  name: z.string().trim().min(1).max(160),
  brand: z.string().max(120).nullable().optional(),
  category: z.string().max(120).nullable().optional(),
  baseUnit: z.enum(["g", "ml"]).default("g"),
  defaultServingGrams: z.number().finite().positive().max(5000).default(100),
  defaultServingLabel: z.string().max(120).default("100 g"),
  imageUrl: z
    .string()
    .max(2048)
    .refine((val) => isSafeImageUrl(val), "URL image invalide")
    .nullable()
    .optional(),
  nutriScore: z.string().max(10).nullable().optional(),
  nutritionPer100g: z
    .record(z.string(), z.number().finite().min(0).max(100_000).nullable())
    .default({}),
});

const publishSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(300).optional(),
  mealType: z.enum(["breakfast", "lunch", "dinner", "snack"]),
  prepMinutes: z.number().int().min(1).max(240).default(15),
  servings: z.number().positive().max(20).default(1),
  cookedWeightGrams: z.number().positive().max(10_000).nullable().optional(),
  steps: z.array(z.string().trim().min(1).max(500)).max(12).default([]),
  photoDataUrl: z.string().max(500_000).nullable().optional(),
  ingredients: z
    .array(
      z.object({
        id: z.string().min(1).max(160),
        quantityGrams: z.number().finite().positive().max(10_000),
        food: publishedFoodSchema,
      }),
    )
    .min(1)
    .max(30),
});

function sanitizeFoodItem(raw: z.infer<typeof publishedFoodSchema>): FoodItem {
  const nutrition = emptyFoodNutrition();
  for (const key of Object.keys(nutrition) as Array<keyof typeof nutrition>) {
    const val = raw.nutritionPer100g[key];
    if (typeof val === "number" && Number.isFinite(val) && val >= 0) {
      nutrition[key] = val;
    }
  }
  return {
    id: raw.id,
    source: raw.source,
    externalId: raw.externalId ?? null,
    barcode: raw.barcode ?? null,
    name: raw.name,
    brand: raw.brand ?? null,
    category: raw.category ?? null,
    baseUnit: raw.baseUnit,
    defaultServingGrams: raw.defaultServingGrams,
    defaultServingLabel: raw.defaultServingLabel,
    imageUrl: raw.imageUrl ?? null,
    nutriScore: raw.nutriScore ?? null,
    nutritionPer100g: nutrition,
  };
}

/**
 * Publie une recette utilisateur dans la communauté après validation obligatoire par l'IA.
 */
export async function POST(request: Request) {
  const guard = await guardApiRequest(request, {
    bucket: "recipes:publish",
    rateLimit: { max: 10, windowMs: 10 * 60_000 },
    requireAuth: true,
    checkCsrf: true,
    requireOriginInProd: true,
  });
  if (!guard.ok) return guard.response;

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: "Base de données PostgreSQL non configurée." },
      { status: 503 },
    );
  }

  if (!guard.userId || !guard.user) {
    return NextResponse.json(
      { error: "Tu dois être connecté pour publier une recette publique." },
      { status: 401 },
    );
  }

  const bodyRes = await readJsonBodyWithLimit(request, 600 * 1024);
  if (!bodyRes.ok) return bodyRes.response;

  const parsed = publishSchema.safeParse(bodyRes.data);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          "Vérifie le nom, les quantités et les ingrédients de ta recette.",
      },
      { status: 400 },
    );
  }

  const data = parsed.data;
  const typedIngredients: RecipeIngredient[] = data.ingredients.map((ing) => ({
    id: ing.id,
    quantityGrams: ing.quantityGrams,
    food: sanitizeFoodItem(ing.food),
  }));

  const computed = buildSavedRecipe({
    name: data.name,
    description: data.description,
    servings: data.servings,
    cookedWeightGrams: data.cookedWeightGrams ?? null,
    ingredients: typedIngredients,
  });

  const portionGrams =
    computed.effectiveWeightGrams / Math.max(0.25, computed.servings);
  const perPortionNutrition = scaleNutrition(computed.per100g, portionGrams);

  // Étape obligatoire : Vérification IA avant publication finale
  const review = await reviewRecipeForPublication({
    name: computed.name,
    description: computed.description,
    mealType: data.mealType,
    servings: computed.servings,
    ingredients: typedIngredients.map((i) => ({
      name: i.food.name,
      quantityGrams: i.quantityGrams,
    })),
    steps: data.steps,
    perPortionNutrition,
  });

  if (!review.approved) {
    return NextResponse.json(
      {
        approved: false,
        review,
      },
      { status: 422 },
    );
  }

  try {
    const db = getDb();
    const authorName =
      guard.user.name?.trim() ||
      guard.user.email?.split("@")[0] ||
      "Membre EatScanAI";

    const [inserted] = await db
      .insert(communityRecipes)
      .values({
        authorId: guard.userId,
        authorName,
        name: computed.name,
        description: computed.description ?? null,
        mealType: data.mealType,
        prepMinutes: data.prepMinutes,
        servings: computed.servings,
        cookedWeightGrams: computed.cookedWeightGrams ?? null,
        rawWeightGrams: computed.rawWeightGrams,
        effectiveWeightGrams: computed.effectiveWeightGrams,
        ingredients: computed.ingredients,
        steps: data.steps,
        tags:
          review.suggestedTags.length > 0
            ? review.suggestedTags
            : ["Communauté"],
        totalNutrition: computed.totalNutrition,
        per100g: computed.per100g,
        aiScore: review.score,
        aiReviewNote: review.reason,
      })
      .returning();

    let photoUrl: string | null = null;
    let photoStatus: "ready" | "pending" = "ready";

    if (inserted?.id) {
      const communityRecipeId = `community-${inserted.id}`;
      let savedUserPhoto = false;

      if (data.photoDataUrl) {
        try {
          savedUserPhoto = await saveUploadedRecipePhoto(
            communityRecipeId,
            data.photoDataUrl,
          );
          if (savedUserPhoto) {
            photoUrl = `/api/recipes/photo/${encodeURIComponent(communityRecipeId)}`;
            photoStatus = "ready";
          }
        } catch {
          savedUserPhoto = false;
        }
      }

      if (!savedUserPhoto) {
        try {
          const generated = await generateOrQueueRecipePhoto({
            recipeId: communityRecipeId,
            name: computed.name,
            ingredients: typedIngredients.map((i) => i.food.name),
            mealType: data.mealType,
          });
          photoUrl = generated.imageUrl;
          photoStatus = generated.status;
        } catch {
          // Non bloquant
        }
      }
    }

    return NextResponse.json({
      approved: true,
      review,
      recipeId: inserted?.id ?? null,
      photoUrl,
      photoStatus,
    });
  } catch {
    return NextResponse.json(
      {
        error: "Impossible d'enregistrer la recette pour le moment.",
      },
      { status: 500 },
    );
  }
}
