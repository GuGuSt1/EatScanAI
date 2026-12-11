import { describe, expect, it } from "vitest";
import {
  DEFAULT_NOTIFICATION_SETTINGS,
  computeNextLiveActivity,
  evaluateDailyReminders,
  normalizeNotificationSettings,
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

  it("respecte les horaires personnalisés d'eau et de repas (avec collation activée)", () => {
    const customSettings = normalizeNotificationSettings({
      waterTimes: ["09:15", "18:00"],
      mealTimes: {
        breakfast: "07:30",
        lunch: "12:00",
        snack: "16:10",
        dinner: "21:00",
      },
      snackEnabled: true,
      planEnabled: false,
    });

    const beforeSlot = evaluateDailyReminders({
      nowHour: 9,
      nowMinute: 10,
      todayIso: "2026-12-07",
      waterMl: 0,
      targetWaterMl: 2000,
      todayMealTypesFilled: ["breakfast"],
      todayPlannedItems: [],
      settings: customSettings,
    });
    expect(beforeSlot).toHaveLength(0);

    const afterSnack = evaluateDailyReminders({
      nowHour: 16,
      nowMinute: 20,
      todayIso: "2026-12-07",
      waterMl: 500,
      targetWaterMl: 2000,
      todayMealTypesFilled: ["breakfast", "lunch"],
      todayPlannedItems: [],
      settings: customSettings,
    });
    expect(afterSnack.some((r) => r.category === "water" && r.title.includes("09:15"))).toBe(true);
    expect(afterSnack.some((r) => r.category === "meal" && r.mealTypeToLog === "snack")).toBe(true);
  });

  it("calcule correctement l'état Live Activity (urgent, upcoming avec compte à rebours, completed)", () => {
    const template = buildBalancedDietDayTemplate();
    const first = template[0]!;
    const checkedPlan = [
      {
        id: "p1",
        date: "2026-12-07",
        mealType: "breakfast" as const,
        food: first.food,
        quantityGrams: 100,
        plannedNutrition: scaleNutrition(first.food.nutritionPer100g, 100),
        checked: true,
        checkedAt: "2026-12-07T08:30:00.000Z",
        linkedDiaryEntryId: "d1",
      },
    ];

    // 1. Prochain rappel à venir (upcoming)
    const upcoming = computeNextLiveActivity({
      nowHour: 9,
      nowMinute: 30,
      todayIso: "2026-12-07",
      waterMl: 500,
      targetWaterMl: 2000,
      todayMealTypesFilled: ["breakfast"],
      todayPlannedItems: checkedPlan,
      settings: DEFAULT_NOTIFICATION_SETTINGS,
    });
    expect(upcoming.mode).toBe("upcoming");
    expect(upcoming.category).toBe("water");
    expect(upcoming.countdownLabel).toBe("dans 30 min");
    expect(upcoming.targetTimeLabel).toBe("10:00");

    // 2. Rappel urgent quand l'eau est en retard après l'heure
    const urgent = computeNextLiveActivity({
      nowHour: 14,
      nowMinute: 0,
      todayIso: "2026-12-07",
      waterMl: 250,
      targetWaterMl: 2000,
      todayMealTypesFilled: ["breakfast", "lunch"],
      todayPlannedItems: checkedPlan,
      settings: DEFAULT_NOTIFICATION_SETTINGS,
    });
    expect(urgent.mode).toBe("urgent");
    expect(urgent.category).toBe("water");
    expect(urgent.countdownLabel).toBe("Maintenant");
    expect(urgent.quickWaterMl).toBe(250);

    // 3. Journée complétée (completed)
    const completed = computeNextLiveActivity({
      nowHour: 22,
      nowMinute: 0,
      todayIso: "2026-12-07",
      waterMl: 2200,
      targetWaterMl: 2000,
      todayMealTypesFilled: ["breakfast", "lunch", "dinner"],
      todayPlannedItems: checkedPlan,
      settings: DEFAULT_NOTIFICATION_SETTINGS,
    });
    expect(completed.mode).toBe("completed");
    expect(completed.category).toBe("all_done");
    expect(completed.countdownLabel).toBe("100 %");
  });

  it("normalise proprement d'anciennes préférences partielles sans casser les réglages", () => {
    const migrated = normalizeNotificationSettings({
      waterEnabled: false,
      waterTimes: ["19:00", "invalid", "09:00", "19:00"],
    });

    expect(migrated.waterEnabled).toBe(false);
    expect(migrated.waterTimes).toEqual(["09:00", "19:00"]);
    expect(migrated.mealTimes).toEqual(DEFAULT_NOTIFICATION_SETTINGS.mealTimes);
    expect(migrated.liveBannerEnabled).toBe(true);
    expect(migrated.persistentOsNotifications).toBe(true);
  });
});
