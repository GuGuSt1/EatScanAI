"use client";

import { useCallback, useEffect, useState } from "react";
import { readAccountItem, writeAccountItem } from "@/lib/account-storage";
import { requestFoodEnrichment } from "@/modules/ai-agent/client";
import { useDiary, type MealType } from "@/modules/diary";
import type { FoodItem } from "@/modules/foods";
import { scaleNutrition } from "@/modules/nutrition";
import { buildSavedRecipe, recipeToFoodItem } from "@/modules/recipes";
import { buildBalancedDietDayTemplate } from "./presets";
import type { PlannedItem } from "./types";

function buildDiaryFoodForRecipeGroup(groupItems: PlannedItem[]): {
  food: FoodItem;
  quantityGrams: number;
} {
  const first = groupItems[0];
  const recipeName = first.recipeName?.trim() || first.food.name || "Recette";
  const saved = buildSavedRecipe({
    id: first.recipeId ?? first.recipeGroupId ?? `plan-recipe-${first.id}`,
    name: recipeName,
    servings: 1,
    ingredients: groupItems.map((item, idx) => ({
      id: `${item.id}-${idx}`,
      food: item.food,
      quantityGrams: item.quantityGrams,
    })),
  });
  const food = recipeToFoodItem(saved);
  return {
    food,
    quantityGrams: food.defaultServingGrams,
  };
}

const PLAN_STORAGE_KEY = "eatscanai.weekly-plan.v1";

function readPlanStorage(): PlannedItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = readAccountItem(PLAN_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PlannedItem[]) : [];
  } catch {
    return [];
  }
}

function writePlanStorage(items: PlannedItem[]) {
  if (typeof window === "undefined") return;
  try {
    writeAccountItem(PLAN_STORAGE_KEY, JSON.stringify(items));
    window.dispatchEvent(new Event("eatscanai-plan-updated"));
  } catch {
    // Ignore storage quota errors
  }
}

export function useWeeklyPlan() {
  const [items, setItems] = useState<PlannedItem[]>([]);
  const { addFoodToMeal, removeEntry, todayIso, customFoods, goals } = useDiary();

  useEffect(() => {
    const sync = () => setItems(readPlanStorage());
    sync();

    window.addEventListener("storage", sync);
    window.addEventListener("eatscanai-plan-updated", sync);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener("eatscanai-plan-updated", sync);
    };
  }, []);

  const updateItems = useCallback(
    (updater: (prev: PlannedItem[]) => PlannedItem[]) => {
      setItems((prev) => {
        const next = updater(prev);
        writePlanStorage(next);
        return next;
      });
    },
    [],
  );

  const addPlannedFood = useCallback(
    (params: {
      date: string;
      mealType: MealType;
      food: FoodItem;
      quantityGrams: number;
    }) => {
      const { date, mealType, food, quantityGrams } = params;
      if (!Number.isFinite(quantityGrams) || quantityGrams <= 0) return;

      const qty = Math.round(quantityGrams * 10) / 10;
      const itemId = crypto.randomUUID();
      const plannedItem: PlannedItem = {
        id: itemId,
        date,
        mealType,
        food,
        quantityGrams: qty,
        plannedNutrition: scaleNutrition(food.nutritionPer100g, qty),
        enrichmentStatus: "loading",
        aiIntel: null,
        checked: false,
        checkedAt: null,
        linkedDiaryEntryId: null,
      };

      updateItems((prev) => [...prev, plannedItem]);

      // Enrichissement automatique par l'Agent IA dès l'ajout au plan
      void requestFoodEnrichment(food, qty).then((enriched) => {
        updateItems((prev) =>
          prev.map((item) => {
            if (item.id !== itemId) return item;
            if (!enriched) {
              return { ...item, enrichmentStatus: "error" };
            }
            const enrichedFood: FoodItem = {
              ...item.food,
              nutritionPer100g: enriched.mergedNutritionPer100g,
            };
            return {
              ...item,
              food: enrichedFood,
              plannedNutrition: scaleNutrition(
                enriched.mergedNutritionPer100g,
                item.quantityGrams,
              ),
              enrichmentStatus: "done",
              aiIntel: enriched.intel,
            };
          }),
        );
      });
    },
    [updateItems],
  );

  const removePlannedItem = useCallback(
    (itemId: string) => {
      updateItems((prev) => {
        const target = prev.find((i) => i.id === itemId);
        if (target?.linkedDiaryEntryId) {
          removeEntry(target.linkedDiaryEntryId);
        }
        return prev.filter((i) => i.id !== itemId);
      });
    },
    [removeEntry, updateItems],
  );

  /**
   * Planifie une recette entière en regroupant tous ses ingrédients sous un même
   * `recipeGroupId` pour qu'elle s'affiche comme une seule carte Recette tout en
   * conservant chaque ingrédient pour la liste de courses et les 38 nutriments.
   */
  const addPlannedRecipe = useCallback(
    (params: {
      date: string;
      mealType: MealType;
      recipeId?: string | null;
      recipeName: string;
      ingredients: Array<{ food: FoodItem; quantityGrams: number }>;
    }) => {
      const { date, mealType, recipeId, recipeName, ingredients } = params;
      const validIngredients = ingredients.filter(
        (ing) => Number.isFinite(ing.quantityGrams) && ing.quantityGrams > 0,
      );
      if (validIngredients.length === 0) return;

      const groupId = crypto.randomUUID();
      const created: PlannedItem[] = validIngredients.map((ing) => {
        const qty = Math.round(ing.quantityGrams * 10) / 10;
        return {
          id: crypto.randomUUID(),
          date,
          mealType,
          food: ing.food,
          quantityGrams: qty,
          recipeGroupId: groupId,
          recipeId: recipeId ?? null,
          recipeName: recipeName.trim(),
          plannedNutrition: scaleNutrition(ing.food.nutritionPer100g, qty),
          enrichmentStatus: "done",
          aiIntel: null,
          checked: false,
          checkedAt: null,
          linkedDiaryEntryId: null,
        };
      });

      updateItems((prev) => [...prev, ...created]);
    },
    [updateItems],
  );

  /**
   * Supprime d'un seul coup tous les ingrédients d'une recette planifiée
   * (et son entrée éventuellement déjà cochée dans le journal).
   */
  const removePlannedRecipeGroup = useCallback(
    (recipeGroupId: string) => {
      updateItems((prev) => {
        const entryIdsToRemove = new Set<string>();
        for (const item of prev) {
          if (item.recipeGroupId === recipeGroupId && item.linkedDiaryEntryId) {
            entryIdsToRemove.add(item.linkedDiaryEntryId);
          }
        }
        for (const entryId of entryIdsToRemove) {
          removeEntry(entryId);
        }
        return prev.filter((i) => i.recipeGroupId !== recipeGroupId);
      });
    },
    [removeEntry, updateItems],
  );

  /**
   * Coche ou décoche d'un bloc toute une recette planifiée et synchronise une
   * entrée Plat unique dans le journal (avec tous les nutriments cumulés).
   */
  const togglePlannedRecipeGroup = useCallback(
    (recipeGroupId: string) => {
      updateItems((prev) => {
        const groupItems = prev.filter((i) => i.recipeGroupId === recipeGroupId);
        if (groupItems.length === 0) return prev;
        const allChecked = groupItems.every((i) => i.checked);
        const nowIso = new Date().toISOString();

        if (allChecked) {
          const entryIdsToRemove = new Set<string>();
          for (const item of groupItems) {
            if (item.linkedDiaryEntryId) {
              entryIdsToRemove.add(item.linkedDiaryEntryId);
            }
          }
          for (const entryId of entryIdsToRemove) {
            removeEntry(entryId);
          }
          return prev.map((item) =>
            item.recipeGroupId === recipeGroupId
              ? {
                  ...item,
                  checked: false,
                  checkedAt: null,
                  linkedDiaryEntryId: null,
                }
              : item,
          );
        }

        const existingEntryId =
          groupItems.find((i) => i.checked && i.linkedDiaryEntryId)
            ?.linkedDiaryEntryId ?? null;
        let sharedDiaryEntryId = existingEntryId;
        if (!sharedDiaryEntryId) {
          const { food, quantityGrams } =
            buildDiaryFoodForRecipeGroup(groupItems);
          sharedDiaryEntryId = addFoodToMeal({
            date: groupItems[0].date,
            mealType: groupItems[0].mealType,
            food,
            quantityGrams,
          });
        }

        return prev.map((item) => {
          if (item.recipeGroupId !== recipeGroupId || item.checked) return item;
          return {
            ...item,
            checked: true,
            checkedAt: nowIso,
            linkedDiaryEntryId: sharedDiaryEntryId,
          };
        });
      });
    },
    [addFoodToMeal, removeEntry, updateItems],
  );

  /**
   * Coche ou décoche un aliment planifié et synchronise automatiquement
   * le Journal Quotidien (ajout au check, retrait au uncheck).
   */
  const togglePlannedItem = useCallback(
    (itemId: string) => {
      updateItems((prev) =>
        prev.map((item) => {
          if (item.id !== itemId) return item;

          if (!item.checked) {
            const diaryEntryId = addFoodToMeal({
              date: item.date,
              mealType: item.mealType,
              food: item.food,
              quantityGrams: item.quantityGrams,
              existingIntel: item.aiIntel ?? null,
            });
            return {
              ...item,
              checked: true,
              checkedAt: new Date().toISOString(),
              linkedDiaryEntryId: diaryEntryId,
            };
          }

          if (item.linkedDiaryEntryId) {
            removeEntry(item.linkedDiaryEntryId);
          }
          return {
            ...item,
            checked: false,
            checkedAt: null,
            linkedDiaryEntryId: null,
          };
        }),
      );
    },
    [addFoodToMeal, removeEntry, updateItems],
  );

  /**
   * Coche en un clic tous les aliments non encore cochés d'un repas.
   */
  const checkAllInMeal = useCallback(
    (date: string, mealType: MealType) => {
      updateItems((prev) => {
        const nowIso = new Date().toISOString();
        const groupEntryIds = new Map<string, string | null>();

        return prev.map((item) => {
          if (item.date !== date || item.mealType !== mealType || item.checked) {
            return item;
          }

          if (item.recipeGroupId) {
            let sharedEntryId: string | null;
            if (groupEntryIds.has(item.recipeGroupId)) {
              sharedEntryId = groupEntryIds.get(item.recipeGroupId) ?? null;
            } else {
              const groupItems = prev.filter(
                (i) => i.recipeGroupId === item.recipeGroupId,
              );
              const existing =
                groupItems.find((i) => i.checked && i.linkedDiaryEntryId)
                  ?.linkedDiaryEntryId ?? null;
              if (existing) {
                sharedEntryId = existing;
              } else {
                const { food, quantityGrams } =
                  buildDiaryFoodForRecipeGroup(groupItems);
                sharedEntryId = addFoodToMeal({
                  date,
                  mealType,
                  food,
                  quantityGrams,
                });
              }
              groupEntryIds.set(item.recipeGroupId, sharedEntryId);
            }
            return {
              ...item,
              checked: true,
              checkedAt: nowIso,
              linkedDiaryEntryId: sharedEntryId,
            };
          }

          const diaryEntryId = addFoodToMeal({
            date: item.date,
            mealType: item.mealType,
            food: item.food,
            quantityGrams: item.quantityGrams,
            existingIntel: item.aiIntel ?? null,
          });
          return {
            ...item,
            checked: true,
            checkedAt: nowIso,
            linkedDiaryEntryId: diaryEntryId,
          };
        });
      });
    },
    [addFoodToMeal, updateItems],
  );

  /**
   * Copie le plan d'une journée vers toutes les autres dates fournies
   * (pratique pour préparer sa semaine de régime en 10 secondes).
   */
  const copyDayToDates = useCallback(
    (sourceDate: string, targetDates: string[]) => {
      updateItems((prev) => {
        const sourceItems = prev.filter((i) => i.date === sourceDate);
        if (sourceItems.length === 0) return prev;

        const additions: PlannedItem[] = [];
        for (const targetDate of targetDates) {
          if (targetDate === sourceDate) continue;
          const remappedGroupIds = new Map<string, string>();
          for (const src of sourceItems) {
            let nextGroupId = src.recipeGroupId ?? null;
            if (nextGroupId) {
              if (!remappedGroupIds.has(nextGroupId)) {
                remappedGroupIds.set(nextGroupId, crypto.randomUUID());
              }
              nextGroupId = remappedGroupIds.get(nextGroupId)!;
            }
            additions.push({
              ...src,
              id: crypto.randomUUID(),
              date: targetDate,
              recipeGroupId: nextGroupId,
              checked: false,
              checkedAt: null,
              linkedDiaryEntryId: null,
            });
          }
        }
        return [...prev, ...additions];
      });
    },
    [updateItems],
  );

  /**
   * Remplit une journée (ou toute la semaine) avec le modèle de régime équilibré
   * calibré automatiquement sur l'objectif calorique de l'utilisateur.
   */
  const applyStarterTemplate = useCallback(
    (dates: string[]) => {
      const template = buildBalancedDietDayTemplate(goals.targetCalories);
      updateItems((prev) => {
        const additions: PlannedItem[] = [];
        for (const date of dates) {
          for (const entry of template) {
            additions.push({
              id: crypto.randomUUID(),
              date,
              mealType: entry.mealType,
              food: entry.food,
              quantityGrams: entry.quantityGrams,
              plannedNutrition: scaleNutrition(
                entry.food.nutritionPer100g,
                entry.quantityGrams,
              ),
              checked: false,
              checkedAt: null,
              linkedDiaryEntryId: null,
            });
          }
        }
        return [...prev, ...additions];
      });
    },
    [goals.targetCalories, updateItems],
  );

  const clearDayPlan = useCallback(
    (date: string) => {
      updateItems((prev) => {
        const entryIdsToRemove = new Set<string>();
        for (const item of prev) {
          if (item.date === date && item.linkedDiaryEntryId) {
            entryIdsToRemove.add(item.linkedDiaryEntryId);
          }
        }
        for (const entryId of entryIdsToRemove) {
          removeEntry(entryId);
        }
        return prev.filter((item) => item.date !== date);
      });
    },
    [removeEntry, updateItems],
  );

  const clearMealPlan = useCallback(
    (date: string, mealType: MealType) => {
      updateItems((prev) => {
        const entryIdsToRemove = new Set<string>();
        for (const item of prev) {
          if (
            item.date === date &&
            item.mealType === mealType &&
            item.linkedDiaryEntryId
          ) {
            entryIdsToRemove.add(item.linkedDiaryEntryId);
          }
        }
        for (const entryId of entryIdsToRemove) {
          removeEntry(entryId);
        }
        return prev.filter(
          (item) => !(item.date === date && item.mealType === mealType),
        );
      });
    },
    [removeEntry, updateItems],
  );

  const replaceMealPlan = useCallback(
    (
      date: string,
      mealType: MealType,
      entries: Array<{
        food: FoodItem;
        quantityGrams: number;
        recipeGroupId?: string | null;
        recipeId?: string | null;
        recipeName?: string | null;
      }>,
    ) => {
      updateItems((prev) => {
        const kept = prev.filter(
          (item) =>
            !(item.date === date && item.mealType === mealType && !item.checked),
        );
        const created: PlannedItem[] = entries.map((e) => {
          const qty = Math.max(5, Math.round(e.quantityGrams));
          return {
            id: crypto.randomUUID(),
            date,
            mealType,
            food: e.food,
            quantityGrams: qty,
            recipeGroupId: e.recipeGroupId ?? null,
            recipeId: e.recipeId ?? null,
            recipeName: e.recipeName ?? null,
            plannedNutrition: scaleNutrition(e.food.nutritionPer100g, qty),
            enrichmentStatus: "done",
            aiIntel: null,
            checked: false,
            checkedAt: null,
            linkedDiaryEntryId: null,
          };
        });
        return [...kept, ...created];
      });
    },
    [updateItems],
  );

  /**
   * Remplace les items non cochés d'une semaine par un plan complet généré par l'Agent IA.
   */
  const applyGeneratedWeekPlan = useCallback(
    (
      weekDates: string[],
      entries: Array<{
        date: string;
        mealType: MealType;
        food: FoodItem;
        quantityGrams: number;
        recipeGroupId?: string | null;
        recipeId?: string | null;
        recipeName?: string | null;
      }>,
    ) => {
      const weekSet = new Set(weekDates);
      updateItems((prev) => {
        const kept = prev.filter(
          (item) => !weekSet.has(item.date) || item.checked,
        );
        const created: PlannedItem[] = entries.map((e) => {
          const qty = Math.max(5, Math.round(e.quantityGrams));
          return {
            id: crypto.randomUUID(),
            date: e.date,
            mealType: e.mealType,
            food: e.food,
            quantityGrams: qty,
            recipeGroupId: e.recipeGroupId ?? null,
            recipeId: e.recipeId ?? null,
            recipeName: e.recipeName ?? null,
            plannedNutrition: scaleNutrition(e.food.nutritionPer100g, qty),
            enrichmentStatus: "done",
            aiIntel: null,
            checked: false,
            checkedAt: null,
            linkedDiaryEntryId: null,
          };
        });
        return [...kept, ...created];
      });
    },
    [updateItems],
  );

  return {
    items,
    todayIso,
    customFoods,
    goals,
    addPlannedFood,
    addPlannedRecipe,
    removePlannedItem,
    removePlannedRecipeGroup,
    togglePlannedItem,
    togglePlannedRecipeGroup,
    checkAllInMeal,
    copyDayToDates,
    applyStarterTemplate,
    applyGeneratedWeekPlan,
    clearDayPlan,
    clearMealPlan,
    replaceMealPlan,
  };
}
