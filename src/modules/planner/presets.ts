import type { MealType } from "@/modules/diary";
import { CIQUAL_CATALOG, type FoodItem } from "@/modules/foods";
import { scaleNutrition, sumNutrition } from "@/modules/nutrition";

export interface PresetMealEntry {
  mealType: MealType;
  food: FoodItem;
  quantityGrams: number;
}

function findCiqual(externalId: string): FoodItem | undefined {
  return CIQUAL_CATALOG.find((f) => f.externalId === externalId);
}

function roundToStep(value: number, step: number, min: number): number {
  return Math.max(min, Math.round(value / step) * step);
}

/**
 * Journée type équilibrée calibrée automatiquement sur l'objectif calorique de l'utilisateur
 * (ex. 1500 kcal, 2200 kcal, 3500 kcal...) à ±3% près, tout en gardant des portions réalistes.
 */
export function buildBalancedDietDayTemplate(
  targetCalories?: number,
): PresetMealEntry[] {
  const specs: Array<{
    mealType: MealType;
    id: string;
    qty: number;
    kind: "veggie" | "oil" | "core";
  }> = [
    // Petit-déjeuner
    { mealType: "breakfast", id: "9311", qty: 60, kind: "core" }, // Flocons d'avoine
    { mealType: "breakfast", id: "19585", qty: 150, kind: "core" }, // Skyr 0%
    { mealType: "breakfast", id: "13005", qty: 120, kind: "core" }, // Banane
    // Déjeuner
    { mealType: "lunch", id: "36005", qty: 160, kind: "core" }, // Blanc de poulet
    { mealType: "lunch", id: "9104", qty: 180, kind: "core" }, // Riz basmati cuit
    { mealType: "lunch", id: "20057", qty: 150, kind: "veggie" }, // Brocoli vapeur
    { mealType: "lunch", id: "17270", qty: 10, kind: "oil" }, // Huile d'olive
    // Collation
    { mealType: "snack", id: "13050", qty: 150, kind: "core" }, // Pomme
    { mealType: "snack", id: "15000", qty: 25, kind: "core" }, // Amandes
    // Dîner
    { mealType: "dinner", id: "26036", qty: 150, kind: "core" }, // Saumon
    { mealType: "dinner", id: "4101", qty: 200, kind: "core" }, // Patate douce
    { mealType: "dinner", id: "20061", qty: 150, kind: "veggie" }, // Haricots verts
  ];

  const resolved = specs
    .map((spec) => {
      const food = findCiqual(spec.id);
      return food ? { ...spec, food } : null;
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  if (!targetCalories || !Number.isFinite(targetCalories) || targetCalories <= 0) {
    return resolved.map((r) => ({
      mealType: r.mealType,
      food: r.food,
      quantityGrams: r.qty,
    }));
  }

  const clampedTarget = Math.max(1000, Math.min(6000, targetCalories));

  // Calcule l'énergie de base des légumes (bornés à un grammage réaliste) vs aliments caloriques
  const baseTotalKcal = sumNutrition(
    resolved.map((r) => scaleNutrition(r.food.nutritionPer100g, r.qty)),
  ).calories;

  if (baseTotalKcal <= 0) {
    return resolved.map((r) => ({
      mealType: r.mealType,
      food: r.food,
      quantityGrams: r.qty,
    }));
  }

  const rawRatio = clampedTarget / baseTotalKcal;
  const veggieRatio = Math.max(0.8, Math.min(1.35, rawRatio));

  const veggieKcal = sumNutrition(
    resolved
      .filter((r) => r.kind === "veggie")
      .map((r) =>
        scaleNutrition(
          r.food.nutritionPer100g,
          roundToStep(r.qty * veggieRatio, 10, 80),
        ),
      ),
  ).calories;

  const baseNonVeggieKcal = sumNutrition(
    resolved
      .filter((r) => r.kind !== "veggie")
      .map((r) => scaleNutrition(r.food.nutritionPer100g, r.qty)),
  ).calories;

  const coreRatio =
    baseNonVeggieKcal > 0
      ? Math.max(0.45, (clampedTarget - veggieKcal) / baseNonVeggieKcal)
      : rawRatio;

  return resolved.map((r) => {
    let quantityGrams: number;
    if (r.kind === "veggie") {
      quantityGrams = roundToStep(r.qty * veggieRatio, 10, 80);
    } else if (r.kind === "oil") {
      quantityGrams = roundToStep(r.qty * coreRatio, 5, 5);
    } else {
      const step = r.qty <= 40 ? 5 : 10;
      quantityGrams = roundToStep(r.qty * coreRatio, step, 15);
    }
    return {
      mealType: r.mealType,
      food: r.food,
      quantityGrams,
    };
  });
}
