import type {
  EnrichedFoodIntel,
  EnrichmentStatus,
} from "@/modules/ai-agent";
import type { MealType } from "@/modules/diary";
import type { FoodItem } from "@/modules/foods";
import type { NutritionTotals } from "@/modules/nutrition";

export interface PlannedItem {
  id: string;
  date: string; // YYYY-MM-DD
  mealType: MealType;
  food: FoodItem;
  quantityGrams: number;
  /** Apports prévus pour cet item (enrichis automatiquement par l'agent IA) */
  plannedNutrition: NutritionTotals;
  enrichmentStatus?: EnrichmentStatus;
  aiIntel?: EnrichedFoodIntel | null;
  /** Coché = consommé */
  checked: boolean;
  checkedAt: string | null;
  /** ID de l'entrée synchronisée dans le journal quotidien */
  linkedDiaryEntryId: string | null;
}

export interface WeekDayInfo {
  iso: string;
  shortName: string; // Lun, Mar...
  dayNumber: number;
  fullLabel: string;
}

const SHORT_DAY_NAMES = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];

function parseIsoParts(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

function toIso(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Retourne le lundi (YYYY-MM-DD) de la semaine contenant `isoDate`.
 */
export function getWeekStartMonday(isoDate: string): string {
  const date = parseIsoParts(isoDate);
  const jsDay = date.getDay(); // 0=dim, 1=lun, ..., 6=sam
  const diffToMonday = jsDay === 0 ? -6 : 1 - jsDay;
  date.setDate(date.getDate() + diffToMonday);
  return toIso(date);
}

/**
 * Retourne les 7 jours (Lun -> Dim) à partir d'un lundi ISO.
 */
export function getWeekDays(mondayIso: string): WeekDayInfo[] {
  const start = parseIsoParts(mondayIso);
  return Array.from({ length: 7 }, (_, idx) => {
    const d = new Date(start);
    d.setDate(start.getDate() + idx);
    return {
      iso: toIso(d),
      shortName: SHORT_DAY_NAMES[idx],
      dayNumber: d.getDate(),
      fullLabel: new Intl.DateTimeFormat("fr-FR", {
        weekday: "long",
        day: "numeric",
        month: "long",
      }).format(d),
    };
  });
}

export function formatWeekRangeLabel(mondayIso: string): string {
  if (!mondayIso) return "Semaine en cours";
  const start = parseIsoParts(mondayIso);
  const end = new Date(start);
  end.setDate(start.getDate() + 6);

  const fmtStart = new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "short",
  }).format(start);
  const fmtEnd = new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(end);

  return `${fmtStart} – ${fmtEnd}`;
}

export interface WeekProgressSummary {
  totalItems: number;
  checkedItems: number;
  completionPct: number;
  plannedCalories: number;
  consumedCalories: number;
  completedDaysCount: number;
}

export function computeWeekProgress(
  weekDays: WeekDayInfo[],
  items: PlannedItem[],
): WeekProgressSummary {
  const daySet = new Set(weekDays.map((d) => d.iso));
  const weekItems = items.filter((item) => daySet.has(item.date));

  const totalItems = weekItems.length;
  const checkedItems = weekItems.filter((item) => item.checked).length;
  const completionPct =
    totalItems > 0 ? Math.round((checkedItems / totalItems) * 100) : 0;

  let plannedCalories = 0;
  let consumedCalories = 0;
  for (const item of weekItems) {
    plannedCalories += item.plannedNutrition.calories;
    if (item.checked) {
      consumedCalories += item.plannedNutrition.calories;
    }
  }

  let completedDaysCount = 0;
  for (const day of weekDays) {
    const dayItems = weekItems.filter((item) => item.date === day.iso);
    if (dayItems.length > 0 && dayItems.every((item) => item.checked)) {
      completedDaysCount += 1;
    }
  }

  return {
    totalItems,
    checkedItems,
    completionPct,
    plannedCalories: Math.round(plannedCalories),
    consumedCalories: Math.round(consumedCalories),
    completedDaysCount,
  };
}
