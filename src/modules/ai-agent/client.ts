"use client";

import type { FoodItem } from "@/modules/foods";
import type { EnrichFoodResponse } from "./types";

const CACHE_KEY = "eatscanai.ai-enrichment-cache.v1";

function readCache(): Record<string, EnrichFoodResponse> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, EnrichFoodResponse>)
      : {};
  } catch {
    return {};
  }
}

function writeCache(cache: Record<string, EnrichFoodResponse>) {
  if (typeof window === "undefined") return;
  try {
    // Garde les 150 derniers aliments enrichis pour rester léger
    const entries = Object.entries(cache).slice(-150);
    window.localStorage.setItem(
      CACHE_KEY,
      JSON.stringify(Object.fromEntries(entries)),
    );
  } catch {
    // Ignore quota errors
  }
}

/**
 * Appelle l'Agent d'Enrichissement Nutritionnel (avec cache local par foodId
 * afin d'éviter des appels redondants sur un produit déjà analysé).
 */
export async function requestFoodEnrichment(
  food: FoodItem,
  quantityGrams: number,
  options?: { forceRefresh?: boolean },
): Promise<EnrichFoodResponse | null> {
  const cache = readCache();
  const cached = cache[food.id];

  // Si déjà enrichi par Gemini (ou pas de refresh forcé), réutilisation instantanée
  if (cached && !options?.forceRefresh && cached.intel.engine === "gemini") {
    return cached;
  }

  try {
    const res = await fetch("/api/ai/enrich-food", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        foodId: food.id,
        name: food.name,
        brand: food.brand ?? null,
        category: food.category ?? null,
        barcode: food.barcode ?? null,
        baseUnit: food.baseUnit,
        quantityGrams,
        existingNutritionPer100g: food.nutritionPer100g,
      }),
    });

    if (!res.ok) return null;
    const data = (await res.json()) as EnrichFoodResponse;
    writeCache({ ...cache, [food.id]: data });
    return data;
  } catch {
    return null;
  }
}
