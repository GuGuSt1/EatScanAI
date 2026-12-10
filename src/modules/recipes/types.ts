import type { FoodItem } from "@/modules/foods";
import {
  computeRecipeNutritionPer100g,
  type FoodNutritionPer100g,
  type NutritionTotals,
} from "@/modules/nutrition";

export interface RecipeIngredient {
  id: string;
  food: FoodItem;
  quantityGrams: number;
}

export interface SavedRecipe {
  id: string;
  name: string;
  description?: string;
  imageUrl?: string | null;
  servings: number;
  /** Poids final après cuisson (optionnel, sinon égal au poids total des ingrédients) */
  cookedWeightGrams?: number | null;
  ingredients: RecipeIngredient[];
  rawWeightGrams: number;
  effectiveWeightGrams: number;
  totalNutrition: NutritionTotals;
  per100g: NutritionTotals;
  createdAt: string;
  updatedAt: string;
}

export interface SaveRecipeInput {
  id?: string;
  name: string;
  description?: string;
  imageUrl?: string | null;
  servings: number;
  cookedWeightGrams?: number | null;
  ingredients: RecipeIngredient[];
}

export function buildSavedRecipe(
  input: SaveRecipeInput,
  existingCreatedAt?: string,
): SavedRecipe {
  const servings = Math.max(0.25, input.servings || 1);
  const cookedWeight =
    input.cookedWeightGrams && input.cookedWeightGrams > 0
      ? input.cookedWeightGrams
      : null;

  const computed = computeRecipeNutritionPer100g(
    input.ingredients.map((ing) => ({
      nutritionPer100g: ing.food.nutritionPer100g,
      quantityGrams: ing.quantityGrams,
    })),
    cookedWeight ?? undefined,
  );

  const now = new Date().toISOString();

  return {
    id: input.id ?? crypto.randomUUID(),
    name: input.name.trim(),
    description: input.description?.trim() || undefined,
    imageUrl: input.imageUrl ?? null,
    servings,
    cookedWeightGrams: cookedWeight,
    ingredients: input.ingredients,
    rawWeightGrams: computed.rawWeightGrams,
    effectiveWeightGrams: computed.effectiveWeightGrams,
    totalNutrition: computed.totalNutrition,
    per100g: computed.per100g,
    createdAt: existingCreatedAt ?? now,
    updatedAt: now,
  };
}

/**
 * Convertit un plat pré-enregistré en FoodItem standard afin qu'il soit
 * utilisable partout : Journal, Plan semaine, recherche unifiée et Agent IA.
 */
export function recipeToFoodItem(recipe: SavedRecipe): FoodItem {
  const servingGrams = Math.max(
    1,
    Math.round(recipe.effectiveWeightGrams / Math.max(0.25, recipe.servings)),
  );
  const nutritionPer100g: FoodNutritionPer100g = { ...recipe.per100g };

  return {
    id: `recipe:${recipe.id}`,
    source: "custom",
    externalId: recipe.id,
    barcode: null,
    name: recipe.name,
    brand: "Plat maison",
    category: `Recette (${recipe.ingredients.length} ingrédients)`,
    baseUnit: "g",
    defaultServingGrams: servingGrams,
    defaultServingLabel: `1 portion (${servingGrams} g)`,
    imageUrl: recipe.imageUrl ?? null,
    nutriScore: null,
    nutritionPer100g,
  };
}
