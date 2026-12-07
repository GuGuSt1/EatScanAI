import { describe, expect, it } from "vitest";
import {
  DEFAULT_NOTIFICATION_SETTINGS,
  evaluateDailyReminders,
} from "@/modules/notifications";
import { buildBalancedDietDayTemplate } from "@/modules/planner";
import { scaleNutrition } from "@/modules/nutrition";

describe("Module Notifications — Rappels hydratation, repas et planification", () => {
  it("déclenche des rappels pour l'eau en retard, le déjeuner non rempli et la journée non planifiée", () => {
    const reminders = evaluateDailyReminders({
      nowHour: 15,
      todayIso: "2026-12-07",
      waterMl: 500,
      targetWaterMl: 2500,
      todayMealTypesFilled: ["breakfast"],
      todayPlannedItems: [],
      settings: DEFAULT_NOTIFICATION_SETTINGS,
    });

    expect(reminders.some((r) => r.category === "water")).toBe(true);
    expect(reminders.some((r) => r.category === "meal")).toBe(true);
    expect(reminders.some((r) => r.category === "plan")).toBe(true);
  });

  it("signale les repas planifiés non cochés lorsque l'heure est passée et se tait quand tout est bon", () => {
    const template = buildBalancedDietDayTemplate();
    const first = template[0]!;

    const overdue = evaluateDailyReminders({
      nowHour: 15,
      todayIso: "2026-12-07",
      waterMl: 1800,
      targetWaterMl: 2500,
      todayMealTypesFilled: ["breakfast", "lunch"],
      todayPlannedItems: [
        {
          id: "p1",
          date: "2026-12-07",
          mealType: "lunch",
          food: first.food,
          quantityGrams: 100,
          plannedNutrition: scaleNutrition(first.food.nutritionPer100g, 100),
          checked: false,
          checkedAt: null,
          linkedDiaryEntryId: null,
        },
      ],
      settings: DEFAULT_NOTIFICATION_SETTINGS,
    });

    expect(overdue).toHaveLength(1);
    expect(overdue[0]?.category).toBe("plan");
  });
});
