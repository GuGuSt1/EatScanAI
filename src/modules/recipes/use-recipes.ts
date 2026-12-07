"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { readAccountItem, writeAccountItem } from "@/lib/account-storage";
import {
  buildSavedRecipe,
  recipeToFoodItem,
  type SaveRecipeInput,
  type SavedRecipe,
} from "./types";

const RECIPES_STORAGE_KEY = "eatscanai.recipes.v1";

function readRecipes(): SavedRecipe[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = readAccountItem(RECIPES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedRecipe[]) : [];
  } catch {
    return [];
  }
}

function writeRecipes(recipes: SavedRecipe[]) {
  if (typeof window === "undefined") return;
  try {
    writeAccountItem(RECIPES_STORAGE_KEY, JSON.stringify(recipes));
    window.dispatchEvent(new Event("eatscanai-recipes-updated"));
  } catch {
    // Ignore quota errors
  }
}

export function useRecipes() {
  const [recipes, setRecipes] = useState<SavedRecipe[]>([]);

  useEffect(() => {
    const sync = () => setRecipes(readRecipes());
    sync();

    window.addEventListener("storage", sync);
    window.addEventListener("eatscanai-recipes-updated", sync);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener("eatscanai-recipes-updated", sync);
    };
  }, []);

  const updateRecipes = useCallback(
    (updater: (prev: SavedRecipe[]) => SavedRecipe[]) => {
      setRecipes((prev) => {
        const next = updater(prev);
        writeRecipes(next);
        return next;
      });
    },
    [],
  );

  const saveRecipe = useCallback(
    (input: SaveRecipeInput): SavedRecipe => {
      let savedResult: SavedRecipe | null = null;
      updateRecipes((prev) => {
        const existing = input.id
          ? prev.find((r) => r.id === input.id)
          : undefined;
        const built = buildSavedRecipe(input, existing?.createdAt);
        savedResult = built;

        if (existing) {
          return prev.map((r) => (r.id === existing.id ? built : r));
        }
        return [built, ...prev];
      });
      return savedResult ?? buildSavedRecipe(input);
    },
    [updateRecipes],
  );

  const deleteRecipe = useCallback(
    (recipeId: string) => {
      updateRecipes((prev) => prev.filter((r) => r.id !== recipeId));
    },
    [updateRecipes],
  );

  const recipeFoods = useMemo(
    () => recipes.map(recipeToFoodItem),
    [recipes],
  );

  return {
    recipes,
    recipeFoods,
    saveRecipe,
    deleteRecipe,
  };
}
