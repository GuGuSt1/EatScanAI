import type { FoodNutritionPer100g } from "@/modules/nutrition";

export type FoodSource =
  | "ciqual"
  | "fastfood"
  | "openfoodfacts"
  | "custom"
  | "ai_estimated";

export interface FoodItem {
  id: string;
  source: FoodSource;
  externalId?: string | null;
  barcode?: string | null;
  name: string;
  brand?: string | null;
  category?: string | null;
  baseUnit: "g" | "ml";
  defaultServingGrams: number;
  defaultServingLabel: string;
  imageUrl?: string | null;
  nutriScore?: string | null;
  nutritionPer100g: FoodNutritionPer100g;
}

export interface FoodSearchResponse {
  query: string;
  results: FoodItem[];
  sources: {
    ciqualCount: number;
    fastfoodCount: number;
    supermarketCount?: number;
    openFoodFactsCount: number;
    openFoodFactsStatus: "ok" | "skipped" | "error";
  };
}
