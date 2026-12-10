import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { communityRecipes, getDb } from "@/db";
import { getAuth } from "@/lib/auth";
import { isDatabaseConfigured } from "@/lib/env";
import { scaleNutrition } from "@/modules/nutrition";
import { reviewRecipeForPublication } from "@/modules/recipes/ai-reviewer";
import { generateOrQueueRecipePhoto } from "@/modules/recipes/photo-generator";
import { saveUploadedRecipePhoto } from "@/modules/recipes/photo-storage";
import { buildSavedRecipe, type RecipeIngredient } from "@/modules/recipes/types";

const publishSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(300).optional(),
  mealType: z.enum(["breakfast", "lunch", "dinner", "snack"]),
  prepMinutes: z.number().int().min(1).max(240).default(15),
  servings: z.number().positive().max(20).default(1),
  cookedWeightGrams: z.number().positive().nullable().optional(),
  steps: z.array(z.string().trim().min(1)).max(12).default([]),
  photoDataUrl: z.string().max(500_000).nullable().optional(),
  ingredients: z
    .array(
      z.object({
        id: z.string(),
        quantityGrams: z.number().positive(),
        food: z.any(),
      }),
    )
    .min(1)
    .max(30),
});

/**
 * Publie une recette utilisateur dans la communauté après validation obligatoire par l'IA.
 */
export async function POST(request: Request) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: "Base de données PostgreSQL non configurée." },
      { status: 503 },
    );
  }

  let session;
  try {
    session = await getAuth().api.getSession({ headers: await headers() });
  } catch {
    session = null;
  }

  if (!session?.user?.id) {
    return NextResponse.json(
      { error: "Tu dois être connecté pour publier une recette publique." },
      { status: 401 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Payload JSON invalide." }, { status: 400 });
  }

  const parsed = publishSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Vérifie le nom, les quantités et les ingrédients de ta recette." },
      { status: 400 },
    );
  }

  const data = parsed.data;
  const typedIngredients = data.ingredients as RecipeIngredient[];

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
      session.user.name?.trim() ||
      session.user.email?.split("@")[0] ||
      "Membre EatScanAI";

    const [inserted] = await db
      .insert(communityRecipes)
      .values({
        authorId: session.user.id,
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
        error:
          "Impossible d'enregistrer en base. Pense à lancer `npm.cmd run db:push` pour créer la table community_recipes.",
      },
      { status: 500 },
    );
  }
}
