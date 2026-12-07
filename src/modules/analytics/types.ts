import type { NutrientKey, NutritionTotals } from "@/modules/nutrition";

export interface WeightEntry {
  id: string;
  date: string; // YYYY-MM-DD
  weightKg: number;
  waistCm?: number | null;
  note?: string;
}

export interface DailyStatPoint {
  date: string;
  shortLabel: string; // ex: "07/12"
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  waterMl: number;
  hasData: boolean;
}

export interface NutrientAlertItem {
  key: NutrientKey;
  label: string;
  unit: string;
  avgValue: number;
  targetValue: number;
  pct: number;
}

export interface PeriodAnalytics {
  daysCount: number;
  trackedDaysCount: number;
  currentStreak: number;
  daysOnCalorieTarget: number;
  avgCalories: number;
  avgProtein: number;
  avgCarbs: number;
  avgFat: number;
  avgFiber: number;
  avgWaterMl: number;
  avgTotals: NutritionTotals;
  dailyPoints: DailyStatPoint[];
  deficiencies: NutrientAlertItem[];
  excesses: NutrientAlertItem[];
  strengths: NutrientAlertItem[];
}

export interface WeightSummary {
  latest: WeightEntry | null;
  first: WeightEntry | null;
  deltaFromStartKg: number | null;
  deltaToTargetKg: number | null;
  weeklyRateKg: number | null;
  currentBmi: number | null;
}
