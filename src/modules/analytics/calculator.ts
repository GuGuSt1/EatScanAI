import { shiftIsoDate, type DiaryEntry, type DietGoals } from "@/modules/diary";
import {
  NUTRIENT_CATALOG,
  NUTRIENT_KEYS,
  emptyNutritionTotals,
  sumNutrition,
  type NutrientKey,
} from "@/modules/nutrition";
import type {
  DailyStatPoint,
  NutrientAlertItem,
  PeriodAnalytics,
  WeightEntry,
  WeightSummary,
} from "./types";

function formatShortDay(isoDate: string): string {
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}`;
}

/**
 * Calcule toutes les statistiques nutritionnelles sur les `daysCount` derniers jours
 * jusqu'à `endDateIso` (inclus).
 */
export function computePeriodAnalytics(params: {
  endDateIso: string;
  daysCount: number;
  entries: DiaryEntry[];
  waterByDate: Record<string, number>;
  goals: DietGoals;
}): PeriodAnalytics {
  const { endDateIso, daysCount, entries, waterByDate, goals } = params;
  const safeDays = Math.max(1, daysCount);

  const dates: string[] = [];
  for (let i = safeDays - 1; i >= 0; i -= 1) {
    dates.push(shiftIsoDate(endDateIso, -i));
  }

  const entriesByDate = new Map<string, DiaryEntry[]>();
  for (const entry of entries) {
    const list = entriesByDate.get(entry.date) ?? [];
    list.push(entry);
    entriesByDate.set(entry.date, list);
  }

  const dailyPoints: DailyStatPoint[] = [];
  const trackedDayTotals: Array<ReturnType<typeof sumNutrition>> = [];
  let totalWaterOnTracked = 0;
  let waterTrackedDays = 0;
  let daysOnCalorieTarget = 0;

  for (const date of dates) {
    const dayEntries = entriesByDate.get(date) ?? [];
    const totals = sumNutrition(dayEntries.map((e) => e.nutritionSnapshot));
    const waterMl = waterByDate[date] ?? 0;
    const hasData = dayEntries.length > 0;

    if (hasData) {
      trackedDayTotals.push(totals);
      const tolerance = Math.max(100, goals.targetCalories * 0.1);
      if (Math.abs(totals.calories - goals.targetCalories) <= tolerance) {
        daysOnCalorieTarget += 1;
      }
    }

    if (waterMl > 0) {
      totalWaterOnTracked += waterMl;
      waterTrackedDays += 1;
    }

    dailyPoints.push({
      date,
      shortLabel: formatShortDay(date),
      calories: totals.calories,
      protein: totals.protein,
      carbs: totals.carbs,
      fat: totals.fat,
      fiber: totals.fiber,
      waterMl,
      hasData,
    });
  }

  // Calcul de la série active (streak) en remontant depuis aujourd'hui
  let currentStreak = 0;
  for (let i = 0; i < 365; i -= -1) {
    const checkDate = shiftIsoDate(endDateIso, -i);
    const hasMeals = (entriesByDate.get(checkDate)?.length ?? 0) > 0;
    if (hasMeals) {
      currentStreak += 1;
    } else if (i === 0) {
      // Si pas encore mangé aujourd'hui, on regarde à partir d'hier
      continue;
    } else {
      break;
    }
  }

  const trackedDaysCount = trackedDayTotals.length;
  const avgTotals = emptyNutritionTotals();

  if (trackedDaysCount > 0) {
    const grandSum = sumNutrition(trackedDayTotals);
    for (const key of NUTRIENT_KEYS) {
      const decimals = NUTRIENT_CATALOG[key].decimals;
      const factor = 10 ** decimals;
      avgTotals[key] =
        Math.round((grandSum[key] / trackedDaysCount) * factor) / factor;
    }
  }

  // Détection carences / excès / points forts sur les micronutriments & fibres
  const deficiencies: NutrientAlertItem[] = [];
  const excesses: NutrientAlertItem[] = [];
  const strengths: NutrientAlertItem[] = [];

  if (trackedDaysCount > 0) {
    const keysToAudit: NutrientKey[] = [
      "fiber",
      "sugars",
      "saturatedFat",
      "omega3",
      "sodium",
      "potassium",
      "calcium",
      "magnesium",
      "iron",
      "zinc",
      "vitaminA",
      "vitaminB9",
      "vitaminB12",
      "vitaminC",
      "vitaminD",
      "vitaminE",
      "vitaminK",
    ];

    for (const key of keysToAudit) {
      const meta = NUTRIENT_CATALOG[key];
      const target =
        key === "fiber" ? goals.targetFiberG : meta.defaultDailyTarget;
      if (!target || target <= 0) continue;

      const avgValue = avgTotals[key];
      const pct = Math.round((avgValue / target) * 100);
      const item: NutrientAlertItem = {
        key,
        label: meta.shortLabel,
        unit: meta.unit,
        avgValue,
        targetValue: target,
        pct,
      };

      if (meta.isUpperLimit) {
        if (pct > 100) excesses.push(item);
      } else if (pct < 60) {
        deficiencies.push(item);
      } else if (pct >= 80) {
        strengths.push(item);
      }
    }

    deficiencies.sort((a, b) => a.pct - b.pct);
    excesses.sort((a, b) => b.pct - a.pct);
    strengths.sort((a, b) => b.pct - a.pct);
  }

  return {
    daysCount: safeDays,
    trackedDaysCount,
    currentStreak,
    daysOnCalorieTarget,
    avgCalories: Math.round(avgTotals.calories),
    avgProtein: avgTotals.protein,
    avgCarbs: avgTotals.carbs,
    avgFat: avgTotals.fat,
    avgFiber: avgTotals.fiber,
    avgWaterMl:
      waterTrackedDays > 0
        ? Math.round(totalWaterOnTracked / waterTrackedDays)
        : 0,
    avgTotals,
    dailyPoints,
    deficiencies: deficiencies.slice(0, 5),
    excesses: excesses.slice(0, 4),
    strengths: strengths.slice(0, 4),
  };
}

/**
 * Calcule la synthèse de progression du poids (évolution, reste à perdre/prendre,
 * rythme hebdomadaire et IMC actuel).
 */
export function computeWeightSummary(
  entries: WeightEntry[],
  options?: { heightCm?: number | null; targetWeightKg?: number | null },
): WeightSummary {
  if (entries.length === 0) {
    return {
      latest: null,
      first: null,
      deltaFromStartKg: null,
      deltaToTargetKg: null,
      weeklyRateKg: null,
      currentBmi: null,
    };
  }

  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date));
  const first = sorted[0]!;
  const latest = sorted[sorted.length - 1]!;

  const deltaFromStartKg =
    sorted.length >= 2
      ? Math.round((latest.weightKg - first.weightKg) * 10) / 10
      : 0;

  const deltaToTargetKg =
    options?.targetWeightKg && options.targetWeightKg > 0
      ? Math.round((latest.weightKg - options.targetWeightKg) * 10) / 10
      : null;

  let weeklyRateKg: number | null = null;
  if (sorted.length >= 2) {
    const startMs = Date.parse(first.date);
    const endMs = Date.parse(latest.date);
    const diffDays = (endMs - startMs) / 86_400_000;
    if (diffDays >= 1) {
      weeklyRateKg =
        Math.round(((latest.weightKg - first.weightKg) / (diffDays / 7)) * 100) /
        100;
    }
  }

  let currentBmi: number | null = null;
  if (options?.heightCm && options.heightCm > 0) {
    const hm = options.heightCm / 100;
    currentBmi = Math.round((latest.weightKg / (hm * hm)) * 10) / 10;
  }

  return {
    latest,
    first,
    deltaFromStartKg,
    deltaToTargetKg,
    weeklyRateKg,
    currentBmi,
  };
}

/**
 * Génère un fichier CSV propre des totaux journaliers pour export Excel / Sheets.
 */
export function buildDailyStatsCsv(points: DailyStatPoint[]): string {
  const header = [
    "Date",
    "Calories (kcal)",
    "Proteines (g)",
    "Glucides (g)",
    "Lipides (g)",
    "Fibres (g)",
    "Eau (ml)",
  ].join(";");

  const rows = points.map((p) =>
    [
      p.date,
      p.calories,
      p.protein,
      p.carbs,
      p.fat,
      p.fiber,
      p.waterMl,
    ].join(";"),
  );

  return [header, ...rows].join("\n");
}
