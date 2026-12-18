import { desc } from "drizzle-orm";
import { NextResponse } from "next/server";
import { communityRecipes, getDb } from "@/db";
import { isDatabaseConfigured } from "@/lib/env";
import { guardApiRequest } from "@/lib/security";
import type { CatalogRecipe } from "@/modules/recipes/catalog";
import { resolveFallbackRecipePhoto } from "@/modules/recipes/photo-matcher";
import { getRecipePhotoStates } from "@/modules/recipes/photo-storage";

/**
 * Retourne les recettes publiées et validées par l'IA de la communauté.
 * Les recettes en attente de génération photo (`pending`) sont différées jusqu'à
 * traitement par le cron quotidien (24h max, ou libérées avec fallback après expiration).
 */
export async function GET(request: Request) {
  const guard = await guardApiRequest(request, {
    bucket: "recipes:community",
    rateLimit: { max: 90, windowMs: 60_000 },
  });
  if (!guard.ok) return guard.response;

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ recipes: [] });
  }

  try {
    const db = getDb();
    const rows = await db
      .select()
      .from(communityRecipes)
      .orderBy(desc(communityRecipes.createdAt))
      .limit(100);

    const photoStates = await getRecipePhotoStates(
      rows.map((row) => `community-${row.id}`),
    );

    const mapped: CatalogRecipe[] = rows
      .filter((row) => photoStates.get(`community-${row.id}`) !== "pending")
      .map((row) => {
        const communityId = `community-${row.id}`;
        const state = photoStates.get(communityId);
        const imageUrl =
          state === "ready"
            ? `/api/recipes/photo/${encodeURIComponent(communityId)}`
            : resolveFallbackRecipePhoto({
                name: row.name,
                ingredients: row.ingredients.map((i) => i.food.name),
                mealType: row.mealType,
              });

        return {
          id: communityId,
          name: row.name,
          description: row.description ?? undefined,
          mealType: row.mealType,
          prepMinutes: row.prepMinutes,
          servings: row.servings,
          cookedWeightGrams: row.cookedWeightGrams,
          ingredients: row.ingredients,
          rawWeightGrams: row.rawWeightGrams,
          effectiveWeightGrams: row.effectiveWeightGrams,
          totalNutrition: row.totalNutrition,
          per100g: row.per100g,
          tags: row.tags.length > 0 ? row.tags : ["Communauté"],
          steps:
            row.steps.length > 0
              ? row.steps
              : [
                  "Prépare les ingrédients selon les quantités indiquées et déguste.",
                ],
          imageUrl,
          authorName: row.authorName,
          isCommunity: true,
          createdAt: row.createdAt.toISOString(),
          updatedAt: row.createdAt.toISOString(),
        };
      });

    return NextResponse.json({ recipes: mapped });
  } catch {
    // Si la table n'est pas encore poussée via db:push, on retourne proprement une liste vide
    return NextResponse.json({ recipes: [] });
  }
}
