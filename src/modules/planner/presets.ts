import type { MealType } from "@/modules/diary";
import { CIQUAL_CATALOG, type FoodItem } from "@/modules/foods";

export interface PresetMealEntry {
  mealType: MealType;
  food: FoodItem;
  quantityGrams: number;
}

function findCiqual(externalId: string): FoodItem | undefined {
  return CIQUAL_CATALOG.find((f) => f.externalId === externalId);
}

/**
 * Journée type équilibrée (~1850 kcal, riche en protéines & micronutriments)
 * permettant de remplir un plan de régime en 1 clic puis de l'ajuster librement.
 */
export function buildBalancedDietDayTemplate(): PresetMealEntry[] {
  const specs: Array<{ mealType: MealType; id: string; qty: number }> = [
    // Petit-déjeuner
    { mealType: "breakfast", id: "9311", qty: 60 }, // Flocons d'avoine
    { mealType: "breakfast", id: "19585", qty: 150 }, // Skyr 0%
    { mealType: "breakfast", id: "13005", qty: 120 }, // Banane
    // Déjeuner
    { mealType: "lunch", id: "36005", qty: 160 }, // Blanc de poulet
    { mealType: "lunch", id: "9104", qty: 180 }, // Riz basmati cuit
    { mealType: "lunch", id: "20057", qty: 150 }, // Brocoli vapeur
    { mealType: "lunch", id: "17270", qty: 10 }, // Huile d'olive
    // Collation
    { mealType: "snack", id: "13050", qty: 150 }, // Pomme
    { mealType: "snack", id: "15000", qty: 25 }, // Amandes
    // Dîner
    { mealType: "dinner", id: "26036", qty: 150 }, // Saumon
    { mealType: "dinner", id: "4101", qty: 200 }, // Patate douce
    { mealType: "dinner", id: "20061", qty: 150 }, // Haricots verts
  ];

  const entries: PresetMealEntry[] = [];
  for (const spec of specs) {
    const food = findCiqual(spec.id);
    if (food) {
      entries.push({
        mealType: spec.mealType,
        food,
        quantityGrams: spec.qty,
      });
    }
  }
  return entries;
}
