import { desc } from "drizzle-orm";
import { NextResponse } from "next/server";
import { communityRecipes, getDb } from "@/db";
import { isDatabaseConfigured } from "@/lib/env";
import type { CatalogRecipe } from "@/modules/recipes/catalog";

const DEFAULT_MEAL_IMAGES = {
  breakfast: "/meals/breakfast.jpg",
  lunch: "/meals/lunch.jpg",
  dinner: "/meals/dinner.jpg",
  snack: "/meals/snack.jpg",
} as const;

/**
 * Retourne les recettes publiées et validées par l'IA de la communauté.
 */
export async function GET() {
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

    const mapped: CatalogRecipe[] = rows.map((row) => ({
      id: `community-${row.id}`,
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
          : ["Prépare les ingrédients selon les quantités indiquées et déguste."],
      imageUrl: DEFAULT_MEAL_IMAGES[row.mealType],
      authorName: row.authorName,
      isCommunity: true,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.createdAt.toISOString(),
    }));

    return NextResponse.json({ recipes: mapped });
  } catch {
    // Si la table n'est pas encore poussée via db:push, on retourne proprement une liste vide
    return NextResponse.json({ recipes: [] });
  }
}
