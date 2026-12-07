"use client";

import { useCallback, useEffect, useState } from "react";
import { readAccountItem, writeAccountItem } from "@/lib/account-storage";
import { requestFoodEnrichment } from "@/modules/ai-agent/client";
import type { EnrichedFoodIntel } from "@/modules/ai-agent";
import type { FoodItem } from "@/modules/foods";
import {
  scaleNutrition,
  sumNutrition,
  type NutritionTotals,
} from "@/modules/nutrition";
import {
  DEFAULT_DIET_GOALS,
  formatLocalDateIso,
  getSuggestedMealForTime,
  type DiaryEntry,
  type DietGoals,
  type MealType,
} from "./types";

const STORAGE_KEY = "eatscanai.diary.v1";

interface PersistedDiary {
  entries: DiaryEntry[];
  waterByDate: Record<string, number>;
  customFoods: FoodItem[];
  goals: DietGoals;
}

const EMPTY_STATE: PersistedDiary = {
  entries: [],
  waterByDate: {},
  customFoods: [],
  goals: DEFAULT_DIET_GOALS,
};

function readStorage(): PersistedDiary {
  if (typeof window === "undefined") return EMPTY_STATE;
  try {
    const raw = readAccountItem(STORAGE_KEY);
    if (!raw) return EMPTY_STATE;
    const parsed = JSON.parse(raw) as Partial<PersistedDiary>;
    return {
      entries: Array.isArray(parsed.entries) ? parsed.entries : [],
      waterByDate:
        parsed.waterByDate && typeof parsed.waterByDate === "object"
          ? parsed.waterByDate
          : {},
      customFoods: Array.isArray(parsed.customFoods) ? parsed.customFoods : [],
      goals: { ...DEFAULT_DIET_GOALS, ...(parsed.goals ?? {}) },
    };
  } catch {
    return EMPTY_STATE;
  }
}

function writeStorage(state: PersistedDiary) {
  if (typeof window === "undefined") return;
  try {
    writeAccountItem(STORAGE_KEY, JSON.stringify(state));
    window.dispatchEvent(new Event("eatscanai-diary-updated"));
  } catch {
    // Ignore quota errors in private mode
  }
}

export function useDiary() {
  const [state, setState] = useState<PersistedDiary>(EMPTY_STATE);
  const [hydrated, setHydrated] = useState(false);
  const [todayIso, setTodayIso] = useState("");
  const [suggestedMeal, setSuggestedMeal] = useState<{
    mealType: MealType;
    buttonLabel: string;
  }>({ mealType: "lunch", buttonLabel: "Ajouter un aliment" });

  useEffect(() => {
    const sync = () => {
      const now = new Date();
      setState(readStorage());
      setTodayIso(formatLocalDateIso(now));
      setSuggestedMeal(
        getSuggestedMealForTime(now.getHours(), now.getMinutes()),
      );
      setHydrated(true);
    };
    sync();

    window.addEventListener("storage", sync);
    window.addEventListener("eatscanai-diary-updated", sync);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener("eatscanai-diary-updated", sync);
    };
  }, []);

  const updateState = useCallback(
    (updater: (prev: PersistedDiary) => PersistedDiary) => {
      setState((prev) => {
        const next = updater(prev);
        writeStorage(next);
        return next;
      });
    },
    [],
  );

  const addFoodToMeal = useCallback(
    (params: {
      date: string;
      mealType: MealType;
      food: FoodItem;
      quantityGrams: number;
      existingIntel?: EnrichedFoodIntel | null;
    }): string | null => {
      const { date, mealType, food, quantityGrams, existingIntel } = params;
      if (!Number.isFinite(quantityGrams) || quantityGrams <= 0) return null;

      const qty = Math.round(quantityGrams * 10) / 10;
      const snapshot = scaleNutrition(food.nutritionPer100g, qty);
      const entryId = crypto.randomUUID();
      const entry: DiaryEntry = {
        id: entryId,
        date,
        mealType,
        foodId: food.id,
        label: food.name,
        brand: food.brand,
        source: food.source,
        quantityGrams: qty,
        baseUnit: food.baseUnit,
        nutritionSnapshot: snapshot,
        enrichmentStatus: existingIntel ? "done" : "loading",
        aiIntel: existingIntel ?? null,
        addedAt: new Date().toISOString(),
      };

      updateState((prev) => ({
        ...prev,
        entries: [...prev.entries, entry],
      }));

      // Déclenchement automatique de l'Agent d'Enrichissement IA en arrière-plan
      if (!existingIntel) {
        void requestFoodEnrichment(food, qty).then((enriched) => {
          updateState((prev) => ({
            ...prev,
            entries: prev.entries.map((item) => {
              if (item.id !== entryId) return item;
              if (!enriched) {
                return { ...item, enrichmentStatus: "error" };
              }
              return {
                ...item,
                nutritionSnapshot: scaleNutrition(
                  enriched.mergedNutritionPer100g,
                  item.quantityGrams,
                ),
                enrichmentStatus: "done",
                aiIntel: enriched.intel,
              };
            }),
          }));
        });
      }

      return entryId;
    },
    [updateState],
  );

  const removeEntry = useCallback(
    (entryId: string) => {
      updateState((prev) => ({
        ...prev,
        entries: prev.entries.filter((e) => e.id !== entryId),
      }));
    },
    [updateState],
  );

  const addWater = useCallback(
    (date: string, deltaMl: number) => {
      updateState((prev) => {
        const current = prev.waterByDate[date] ?? 0;
        const next = Math.max(0, current + deltaMl);
        return {
          ...prev,
          waterByDate: { ...prev.waterByDate, [date]: next },
        };
      });
    },
    [updateState],
  );

  const addCustomFood = useCallback(
    (food: FoodItem) => {
      updateState((prev) => ({
        ...prev,
        customFoods: [food, ...prev.customFoods],
      }));
    },
    [updateState],
  );

  const updateGoals = useCallback(
    (partial: Partial<DietGoals>) => {
      updateState((prev) => ({
        ...prev,
        goals: { ...prev.goals, ...partial },
      }));
    },
    [updateState],
  );

  const getDayEntries = useCallback(
    (date: string): DiaryEntry[] =>
      state.entries.filter((entry) => entry.date === date),
    [state.entries],
  );

  const getDayTotals = useCallback(
    (date: string): NutritionTotals =>
      sumNutrition(
        state.entries
          .filter((entry) => entry.date === date)
          .map((entry) => entry.nutritionSnapshot),
      ),
    [state.entries],
  );

  const getDayWater = useCallback(
    (date: string): number => state.waterByDate[date] ?? 0,
    [state.waterByDate],
  );

  return {
    hydrated,
    todayIso,
    suggestedMeal,
    entries: state.entries,
    waterByDate: state.waterByDate,
    customFoods: state.customFoods,
    goals: state.goals,
    getDayEntries,
    getDayTotals,
    getDayWater,
    addFoodToMeal,
    removeEntry,
    addWater,
    addCustomFood,
    updateGoals,
  };
}
