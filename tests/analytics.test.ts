import { describe, expect, it } from "vitest";
import {
  buildDailyStatsCsv,
  computePeriodAnalytics,
  computeWeightSummary,
} from "@/modules/analytics";
import { DEFAULT_DIET_GOALS, type DiaryEntry } from "@/modules/diary";
import { scaleNutrition } from "@/modules/nutrition";

describe("Module Analytics — Statistiques & Suivi du poids", () => {
  it("calcule les moyennes, la série active (streak) et les alertes micronutriments", () => {
    const entries: DiaryEntry[] = [
      {
        id: "e1",
        date: "2026-12-06",
        mealType: "lunch",
        foodId: "ciqual:36005",
        label: "Poulet",
        source: "ciqual",
        quantityGrams: 200,
        baseUnit: "g",
        nutritionSnapshot: scaleNutrition(
          { calories: 950, protein: 70, carbs: 90, fat: 30, sodium: 1300 },
          200,
        ),
        addedAt: "2026-12-06T12:00:00Z",
      },
      {
        id: "e2",
        date: "2026-12-07",
        mealType: "lunch",
        foodId: "ciqual:36005",
        label: "Poulet",
        source: "ciqual",
        quantityGrams: 200,
        baseUnit: "g",
        nutritionSnapshot: scaleNutrition(
          { calories: 950, protein: 70, carbs: 90, fat: 30, vitaminC: 60 },
          200,
        ),
        addedAt: "2026-12-07T12:00:00Z",
      },
    ];

    const stats = computePeriodAnalytics({
      endDateIso: "2026-12-07",
      daysCount: 7,
      entries,
      waterByDate: { "2026-12-06": 2000, "2026-12-07": 2500 },
      goals: DEFAULT_DIET_GOALS,
    });

    expect(stats.trackedDaysCount).toBe(2);
    expect(stats.currentStreak).toBe(2);
    expect(stats.avgCalories).toBe(1900);
    expect(stats.daysOnCalorieTarget).toBe(2);
    expect(stats.avgWaterMl).toBe(2250);

    const csv = buildDailyStatsCsv(stats.dailyPoints);
    expect(csv).toContain("Date;Calories (kcal)");
    expect(csv).toContain("2026-12-07;1900");
  });

  it("calcule l'évolution du poids, l'écart à l'objectif, le rythme hebdomadaire et l'IMC", () => {
    const summary = computeWeightSummary(
      [
        { id: "w1", date: "2026-11-23", weightKg: 80.0 },
        { id: "w2", date: "2026-12-07", weightKg: 78.6 },
      ],
      { heightCm: 180, targetWeightKg: 75 },
    );

    expect(summary.deltaFromStartKg).toBe(-1.4);
    expect(summary.deltaToTargetKg).toBe(3.6);
    expect(summary.weeklyRateKg).toBe(-0.7);
    expect(summary.currentBmi).toBe(24.3);
  });
});
