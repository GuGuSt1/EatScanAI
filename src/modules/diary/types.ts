import type {
  EnrichedFoodIntel,
  EnrichmentStatus,
} from "@/modules/ai-agent";
import type { FoodSource } from "@/modules/foods";
import type { NutritionTotals } from "@/modules/nutrition";

export type MealType = "breakfast" | "lunch" | "dinner" | "snack";

export interface MealTypeMeta {
  id: MealType;
  label: string;
  shortLabel: string;
  placeholder: string;
}

export const MEAL_TYPES: MealTypeMeta[] = [
  {
    id: "breakfast",
    label: "Petit-déjeuner",
    shortLabel: "Petit-déj",
    placeholder: "Flocons d'avoine, œufs, skyr, fruits...",
  },
  {
    id: "lunch",
    label: "Déjeuner",
    shortLabel: "Déjeuner",
    placeholder: "Poulet, riz basmati, brocoli, huile d'olive...",
  },
  {
    id: "dinner",
    label: "Dîner",
    shortLabel: "Dîner",
    placeholder: "Saumon, patate douce, haricots verts...",
  },
  {
    id: "snack",
    label: "Collations",
    shortLabel: "Collation",
    placeholder: "Amandes, pomme, whey, chocolat noir...",
  },
];

export interface DiaryEntry {
  id: string;
  date: string; // YYYY-MM-DD
  mealType: MealType;
  foodId: string;
  label: string;
  brand?: string | null;
  source: FoodSource;
  quantityGrams: number;
  baseUnit: "g" | "ml";
  /** Snapshot figé des apports calculés au moment de la saisie (enrichi par l'agent IA) */
  nutritionSnapshot: NutritionTotals;
  enrichmentStatus?: EnrichmentStatus;
  aiIntel?: EnrichedFoodIntel | null;
  addedAt: string;
}

export type DietMode = "deficit" | "maintenance" | "surplus";

export interface DietGoals {
  mode: DietMode;
  targetCalories: number;
  targetProteinG: number;
  targetCarbsG: number;
  targetFatG: number;
  targetFiberG: number;
  targetWaterMl: number;
}

export const DEFAULT_DIET_GOALS: DietGoals = {
  mode: "deficit",
  targetCalories: 1900,
  targetProteinG: 140,
  targetCarbsG: 190,
  targetFatG: 62,
  targetFiberG: 30,
  targetWaterMl: 2500,
};

export function formatLocalDateIso(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Détermine le repas suggéré et le libellé du bouton principal selon l'heure locale.
 * - 05:00–10:59 -> Petit-déjeuner
 * - 11:00–14:29 -> Déjeuner
 * - 14:30–18:29 -> Collation
 * - 18:30–22:29 -> Dîner
 * - 22:30–04:59 -> Collation
 */
export function getSuggestedMealForTime(
  hour: number,
  minute: number = 0,
): { mealType: MealType; buttonLabel: string } {
  const totalMinutes = hour * 60 + minute;

  if (totalMinutes >= 5 * 60 && totalMinutes < 11 * 60) {
    return { mealType: "breakfast", buttonLabel: "Ajouter petit-déj" };
  }
  if (totalMinutes >= 11 * 60 && totalMinutes < 14 * 60 + 30) {
    return { mealType: "lunch", buttonLabel: "Ajouter déjeuner" };
  }
  if (totalMinutes >= 18 * 60 + 30 && totalMinutes < 22 * 60 + 30) {
    return { mealType: "dinner", buttonLabel: "Ajouter dîner" };
  }
  return { mealType: "snack", buttonLabel: "Ajouter collation" };
}

export function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const date = new Date(y, (m ?? 1) - 1, d ?? 1);
  date.setDate(date.getDate() + deltaDays);
  return formatLocalDateIso(date);
}

export function formatFrenchDateLabel(
  isoDate: string,
  todayIso?: string,
): string {
  if (!isoDate) return "Aujourd'hui";
  if (todayIso) {
    if (isoDate === todayIso) return "Aujourd'hui";
    if (isoDate === shiftIsoDate(todayIso, -1)) return "Hier";
    if (isoDate === shiftIsoDate(todayIso, 1)) return "Demain";
  }

  const [y, m, d] = isoDate.split("-").map(Number);
  const date = new Date(y, (m ?? 1) - 1, d ?? 1);
  return new Intl.DateTimeFormat("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(date);
}
