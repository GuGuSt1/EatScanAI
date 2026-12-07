import { describe, expect, it } from "vitest";
import { CIQUAL_CATALOG } from "@/modules/foods";
import {
  RECIPES_CATALOG,
  buildSavedRecipe,
  getDailySuggestedRecipes,
  recipeToFoodItem,
  searchCatalogRecipes,
} from "@/modules/recipes";
import { scaleNutrition } from "@/modules/nutrition";

describe("Module Recipes — Plats pré-enregistrés & Propositions du jour", () => {
  it("calcule automatiquement les apports par portion et pour 100g et convertit en FoodItem", () => {
    const chicken = CIQUAL_CATALOG.find((f) => f.externalId === "36005")!;
    const rice = CIQUAL_CATALOG.find((f) => f.externalId === "9104")!;

    const recipe = buildSavedRecipe({
      name: "Bowl Poulet Riz",
      servings: 2,
      ingredients: [
        { id: "i1", food: chicken, quantityGrams: 300 },
        { id: "i2", food: rice, quantityGrams: 360 },
      ],
    });

    expect(recipe.rawWeightGrams).toBe(660);
    expect(recipe.effectiveWeightGrams).toBe(660);
    expect(recipe.totalNutrition.calories).toBe(963);

    const asFood = recipeToFoodItem(recipe);
    expect(asFood.id).toBe(`recipe:${recipe.id}`);
    expect(asFood.brand).toBe("Plat maison");
    expect(asFood.defaultServingGrams).toBe(330);

    const onePortion = scaleNutrition(
      asFood.nutritionPer100g,
      asFood.defaultServingGrams,
    );
    expect(onePortion.calories).toBe(482);
  });

  it("propose 4 repas différents chaque jour parmi 40+ recettes et permet la recherche par ingrédient", () => {
    expect(RECIPES_CATALOG.length).toBeGreaterThanOrEqual(40);

    const day1 = getDailySuggestedRecipes("2026-12-07");
    const day2 = getDailySuggestedRecipes("2026-12-08");
    expect(day1).toHaveLength(4);
    expect(day1.map((r) => r.mealType)).toEqual([
      "breakfast",
      "lunch",
      "dinner",
      "snack",
    ]);
    // Fixe toute la journée, change automatiquement le lendemain
    expect(day1.map((r) => r.id)).toEqual(
      getDailySuggestedRecipes("2026-12-07").map((r) => r.id),
    );
    expect(day1.map((r) => r.id)).not.toEqual(day2.map((r) => r.id));

    const salmonResults = searchCatalogRecipes("saumon");
    expect(salmonResults.length).toBeGreaterThan(0);
    expect(searchCatalogRecipes("vegetarien", "lunch").length).toBeGreaterThan(0);
  });
});
