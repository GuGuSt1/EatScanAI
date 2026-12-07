import { z } from "zod";

export const NUTRIENT_KEYS = [
  // Énergie
  "calories",
  // Macronutriments & assimilés
  "protein",
  "carbs",
  "sugars",
  "starch",
  "fiber",
  "fat",
  "cholesterol",
  "alcohol",
  // Acides gras détaillés
  "saturatedFat",
  "monounsaturatedFat",
  "polyunsaturatedFat",
  "omega3",
  "omega6",
  "transFat",
  // Minéraux
  "sodium",
  "potassium",
  "calcium",
  "magnesium",
  "iron",
  "zinc",
  "phosphorus",
  "selenium",
  "copper",
  "manganese",
  "iodine",
  // Vitamines
  "vitaminA",
  "vitaminB1",
  "vitaminB2",
  "vitaminB3",
  "vitaminB5",
  "vitaminB6",
  "vitaminB9",
  "vitaminB12",
  "vitaminC",
  "vitaminD",
  "vitaminE",
  "vitaminK",
] as const;

export type NutrientKey = (typeof NUTRIENT_KEYS)[number];

export type NutrientCategory =
  | "energy"
  | "macro"
  | "fatty_acids"
  | "mineral"
  | "vitamin";

export type NutrientUnit = "kcal" | "g" | "mg" | "µg";

export interface NutrientMeta {
  key: NutrientKey;
  label: string;
  shortLabel: string;
  unit: NutrientUnit;
  category: NutrientCategory;
  /** Valeur Nutritionnelle de Référence (VNR / RNP adulte EFSA-ANSES) */
  defaultDailyTarget: number | null;
  /** Indique si la cible est un plafond maximal (ex: sodium, sucres, graisses saturées) */
  isUpperLimit?: boolean;
  decimals: number;
}

/**
 * Profil nutritionnel d'un aliment pour 100 g ou 100 ml.
 * `null` distingue une valeur non renseignée d'un vrai `0`.
 */
export type FoodNutritionPer100g = Record<NutrientKey, number | null>;

/**
 * Totaux nutritionnels agrégés (toujours numériques, >= 0).
 */
export type NutritionTotals = Record<NutrientKey, number>;

export const nutritionTotalsSchema = z.object(
  Object.fromEntries(
    NUTRIENT_KEYS.map((key) => [key, z.number().min(0).default(0)]),
  ) as Record<NutrientKey, z.ZodDefault<z.ZodNumber>>,
);

export const foodNutritionPer100gSchema = z.object(
  Object.fromEntries(
    NUTRIENT_KEYS.map((key) => [key, z.number().min(0).nullable().default(null)]),
  ) as Record<NutrientKey, z.ZodDefault<z.ZodNullable<z.ZodNumber>>>,
);

export type BiologicalSex = "male" | "female";

export type ActivityLevel =
  | "sedentary"
  | "light"
  | "moderate"
  | "active"
  | "very_active";

export interface MacroDistribution {
  proteinPct: number;
  carbsPct: number;
  fatPct: number;
  alcoholPct: number;
  calculatedKcal: number;
}

export interface RecipeIngredientInput {
  nutritionPer100g: Partial<FoodNutritionPer100g>;
  quantityGrams: number;
}
