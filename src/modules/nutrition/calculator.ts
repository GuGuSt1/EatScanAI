import { NUTRIENT_CATALOG } from "./reference";
import {
  NUTRIENT_KEYS,
  type ActivityLevel,
  type BiologicalSex,
  type FoodNutritionPer100g,
  type MacroDistribution,
  type NutrientKey,
  type NutritionTotals,
  type RecipeIngredientInput,
} from "./types";

const ACTIVITY_MULTIPLIERS: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9,
};

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function emptyNutritionTotals(): NutritionTotals {
  const totals = {} as NutritionTotals;
  for (const key of NUTRIENT_KEYS) {
    totals[key] = 0;
  }
  return totals;
}

export function emptyFoodNutrition(): FoodNutritionPer100g {
  const profile = {} as FoodNutritionPer100g;
  for (const key of NUTRIENT_KEYS) {
    profile[key] = null;
  }
  return profile;
}

/**
 * Calcule les apports nutritionnels d'une portion en grammes (ou ml)
 * à partir d'un profil exprimé pour 100g / 100ml.
 */
export function scaleNutrition(
  per100g: Partial<FoodNutritionPer100g>,
  quantityGrams: number,
): NutritionTotals {
  if (quantityGrams < 0 || !Number.isFinite(quantityGrams)) {
    throw new RangeError("La quantité doit être un nombre positif ou nul.");
  }

  const ratio = quantityGrams / 100;
  const result = emptyNutritionTotals();

  for (const key of NUTRIENT_KEYS) {
    const raw = per100g[key];
    if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
      const decimals = NUTRIENT_CATALOG[key].decimals;
      result[key] = roundTo(raw * ratio, decimals);
    }
  }

  return result;
}

/**
 * Agrège une liste de profils nutritionnels (repas, journée, recette).
 */
export function sumNutrition(
  items: ReadonlyArray<Partial<NutritionTotals>>,
): NutritionTotals {
  const result = emptyNutritionTotals();

  for (const item of items) {
    for (const key of NUTRIENT_KEYS) {
      const value = item[key];
      if (typeof value === "number" && Number.isFinite(value) && value > 0) {
        result[key] += value;
      }
    }
  }

  for (const key of NUTRIENT_KEYS) {
    const decimals = NUTRIENT_CATALOG[key].decimals;
    result[key] = roundTo(result[key], decimals);
  }

  return result;
}

/**
 * Calcule la répartition énergétique (% kcal) entre protéines, glucides, lipides et alcool.
 */
export function computeMacroDistribution(
  totals: Pick<NutritionTotals, "protein" | "carbs" | "fat" | "alcohol">,
): MacroDistribution {
  const proteinKcal = Math.max(0, totals.protein) * 4;
  const carbsKcal = Math.max(0, totals.carbs) * 4;
  const fatKcal = Math.max(0, totals.fat) * 9;
  const alcoholKcal = Math.max(0, totals.alcohol) * 7;

  const calculatedKcal = proteinKcal + carbsKcal + fatKcal + alcoholKcal;
  if (calculatedKcal <= 0) {
    return {
      proteinPct: 0,
      carbsPct: 0,
      fatPct: 0,
      alcoholPct: 0,
      calculatedKcal: 0,
    };
  }

  return {
    proteinPct: roundTo((proteinKcal / calculatedKcal) * 100, 1),
    carbsPct: roundTo((carbsKcal / calculatedKcal) * 100, 1),
    fatPct: roundTo((fatKcal / calculatedKcal) * 100, 1),
    alcoholPct: roundTo((alcoholKcal / calculatedKcal) * 100, 1),
    calculatedKcal: roundTo(calculatedKcal, 0),
  };
}

/**
 * Retourne le pourcentage d'atteinte des VNR / objectifs personnalisés pour chaque nutriment.
 * Retourne `null` pour un nutriment sans cible définie (ou cible = 0).
 */
export function computeDailyReferencePercentages(
  totals: NutritionTotals,
  customTargets?: Partial<Record<NutrientKey, number | null>>,
): Record<NutrientKey, number | null> {
  const percentages = {} as Record<NutrientKey, number | null>;

  for (const key of NUTRIENT_KEYS) {
    const target =
      customTargets && key in customTargets
        ? customTargets[key]
        : NUTRIENT_CATALOG[key].defaultDailyTarget;

    if (typeof target !== "number" || target <= 0) {
      percentages[key] = null;
    } else {
      percentages[key] = roundTo((totals[key] / target) * 100, 1);
    }
  }

  return percentages;
}

/**
 * Calcule le profil nutritionnel pour 100g d'une recette composée.
 * Prend en charge un poids final cuit différent du poids cru total (réduction / absorption d'eau).
 */
export function computeRecipeNutritionPer100g(
  ingredients: ReadonlyArray<RecipeIngredientInput>,
  finalCookedWeightGrams?: number,
): {
  per100g: NutritionTotals;
  totalNutrition: NutritionTotals;
  rawWeightGrams: number;
  effectiveWeightGrams: number;
} {
  const rawWeightGrams = ingredients.reduce(
    (sum, item) => sum + Math.max(0, item.quantityGrams),
    0,
  );
  const scaledItems = ingredients.map((item) =>
    scaleNutrition(item.nutritionPer100g, item.quantityGrams),
  );
  const totalNutrition = sumNutrition(scaledItems);

  const effectiveWeightGrams =
    finalCookedWeightGrams && finalCookedWeightGrams > 0
      ? finalCookedWeightGrams
      : rawWeightGrams;

  if (effectiveWeightGrams <= 0) {
    return {
      per100g: emptyNutritionTotals(),
      totalNutrition,
      rawWeightGrams,
      effectiveWeightGrams: 0,
    };
  }

  const factorTo100g = 100 / effectiveWeightGrams;
  const per100g = emptyNutritionTotals();
  for (const key of NUTRIENT_KEYS) {
    const decimals = NUTRIENT_CATALOG[key].decimals;
    per100g[key] = roundTo(totalNutrition[key] * factorTo100g, decimals);
  }

  return {
    per100g,
    totalNutrition,
    rawWeightGrams: roundTo(rawWeightGrams, 1),
    effectiveWeightGrams: roundTo(effectiveWeightGrams, 1),
  };
}

/**
 * Métabolisme de base (BMR) via l'équation de Mifflin-St Jeor (kcal/jour).
 */
export function computeBmr(params: {
  sex: BiologicalSex;
  weightKg: number;
  heightCm: number;
  ageYears: number;
}): number {
  const { sex, weightKg, heightCm, ageYears } = params;
  const base = 10 * weightKg + 6.25 * heightCm - 5 * ageYears;
  const adjusted = sex === "male" ? base + 5 : base - 161;
  return Math.max(0, Math.round(adjusted));
}

/**
 * Dépense énergétique journalière totale (TDEE) en kcal/jour.
 */
export function computeTdee(bmr: number, activityLevel: ActivityLevel): number {
  return Math.round(Math.max(0, bmr) * ACTIVITY_MULTIPLIERS[activityLevel]);
}

/**
 * Estimation de l'objectif quotidien d'hydratation en ml (35 ml/kg + bonus activité).
 */
export function computeRecommendedWaterMl(
  weightKg: number,
  activityLevel: ActivityLevel,
): number {
  const activityBonus: Record<ActivityLevel, number> = {
    sedentary: 0,
    light: 250,
    moderate: 500,
    active: 750,
    very_active: 1000,
  };
  const raw = Math.max(0, weightKg) * 35 + activityBonus[activityLevel];
  return Math.round(raw / 50) * 50;
}
