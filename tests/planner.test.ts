import { describe, expect, it } from "vitest";
import {
  buildBalancedDietDayTemplate,
  buildWeeklyShoppingList,
  computeWeekProgress,
  formatShoppingListText,
  getWeekDays,
  getWeekStartMonday,
  type PlannedItem,
} from "@/modules/planner";
import { scaleNutrition, sumNutrition } from "@/modules/nutrition";

describe("Module Planner — Plan de la semaine", () => {
  it("calcule le lundi de la semaine quelle que soit la date (y compris dimanche)", () => {
    // 2026-12-06 est un dimanche -> lundi doit être 2026-11-30
    expect(getWeekStartMonday("2026-12-06")).toBe("2026-11-30");
    // 2026-12-07 est un lundi -> lundi reste 2026-12-07
    expect(getWeekStartMonday("2026-12-07")).toBe("2026-12-07");

    const days = getWeekDays("2026-12-07");
    expect(days).toHaveLength(7);
    expect(days[0]?.shortName).toBe("Lun");
    expect(days[6]?.shortName).toBe("Dim");
    expect(days[6]?.iso).toBe("2026-12-13");
  });

  it("calcule la progression, les calories validées et les jours complétés à 100%", () => {
    const days = getWeekDays("2026-12-07");
    const template = buildBalancedDietDayTemplate();
    expect(template.length).toBeGreaterThanOrEqual(8);

    const first = template[0]!;
    const second = template[1]!;

    const planned: PlannedItem[] = [
      {
        id: "1",
        date: "2026-12-07",
        mealType: "breakfast",
        food: first.food,
        quantityGrams: first.quantityGrams,
        plannedNutrition: scaleNutrition(
          first.food.nutritionPer100g,
          first.quantityGrams,
        ),
        checked: true,
        checkedAt: "2026-12-07T08:00:00Z",
        linkedDiaryEntryId: "d1",
      },
      {
        id: "2",
        date: "2026-12-08",
        mealType: "breakfast",
        food: second.food,
        quantityGrams: second.quantityGrams,
        plannedNutrition: scaleNutrition(
          second.food.nutritionPer100g,
          second.quantityGrams,
        ),
        checked: false,
        checkedAt: null,
        linkedDiaryEntryId: null,
      },
    ];

    const summary = computeWeekProgress(days, planned);
    expect(summary.totalItems).toBe(2);
    expect(summary.checkedItems).toBe(1);
    expect(summary.completionPct).toBe(50);
    expect(summary.completedDaysCount).toBe(1);
    expect(summary.consumedCalories).toBe(planned[0]!.plannedNutrition.calories);
    expect(summary.plannedCalories).toBe(
      planned[0]!.plannedNutrition.calories +
        planned[1]!.plannedNutrition.calories,
    );
  });

  it("agrège les doublons de la semaine dans la liste de courses par rayon", () => {
    const template = buildBalancedDietDayTemplate();
    const first = template[0]!;
    const second = template[1]!;

    const planned: PlannedItem[] = [
      {
        id: "1",
        date: "2026-12-07",
        mealType: "breakfast",
        food: first.food,
        quantityGrams: 100,
        plannedNutrition: scaleNutrition(first.food.nutritionPer100g, 100),
        checked: false,
        checkedAt: null,
        linkedDiaryEntryId: null,
      },
      {
        id: "2",
        date: "2026-12-08",
        mealType: "breakfast",
        food: first.food,
        quantityGrams: 150,
        plannedNutrition: scaleNutrition(first.food.nutritionPer100g, 150),
        checked: false,
        checkedAt: null,
        linkedDiaryEntryId: null,
      },
      {
        id: "3",
        date: "2026-12-09",
        mealType: "lunch",
        food: second.food,
        quantityGrams: 80,
        plannedNutrition: scaleNutrition(second.food.nutritionPer100g, 80),
        checked: false,
        checkedAt: null,
        linkedDiaryEntryId: null,
      },
      {
        id: "4",
        date: "2026-12-20", // hors semaine -> doit être ignoré
        mealType: "lunch",
        food: first.food,
        quantityGrams: 500,
        plannedNutrition: scaleNutrition(first.food.nutritionPer100g, 500),
        checked: false,
        checkedAt: null,
        linkedDiaryEntryId: null,
      },
    ];

    const groups = buildWeeklyShoppingList(
      ["2026-12-07", "2026-12-08", "2026-12-09"],
      planned,
    );
    const allItems = groups.flatMap((g) => g.items);
    const aggregatedFirst = allItems.find((i) => i.name === first.food.name);

    expect(allItems).toHaveLength(2);
    expect(aggregatedFirst?.totalGrams).toBe(250);
    expect(aggregatedFirst?.occurrences).toBe(2);

    const txt = formatShoppingListText(groups);
    expect(txt).toContain(first.food.name);
    expect(txt).toContain("250");
  });

  it("calibre le modèle de régime sur l'objectif calorique de la journée (±5%)", () => {
    for (const target of [1500, 2400, 3800]) {
      const template = buildBalancedDietDayTemplate(target);
      const totalKcal = sumNutrition(
        template.map((e) => scaleNutrition(e.food.nutritionPer100g, e.quantityGrams)),
      ).calories;
      expect(totalKcal).toBeGreaterThanOrEqual(target * 0.95);
      expect(totalKcal).toBeLessThanOrEqual(target * 1.05);
    }
  });
});
