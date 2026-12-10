import type { FoodNutritionPer100g } from "@/modules/nutrition";

export type PlateScanMode = "eco" | "hd";

export type PlateNutritionSource =
  | "fastfood"
  | "supermarket"
  | "ciqual"
  | "ai_estimated";

export interface DetectedPlateItem {
  id: string;
  name: string;
  estimatedGrams: number;
  confidence: "high" | "medium" | "low";
  nutritionPer100g: FoodNutritionPer100g;
  nutritionSource?: PlateNutritionSource;
  matchedCatalogName?: string;
}

export interface PlateScanResponse {
  dishTitle: string;
  notes: string;
  items: DetectedPlateItem[];
  mode?: PlateScanMode;
  provider?: string;
  cached?: boolean;
}
