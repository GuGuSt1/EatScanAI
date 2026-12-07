import type { FoodNutritionPer100g } from "@/modules/nutrition";

export interface DetectedPlateItem {
  id: string;
  name: string;
  estimatedGrams: number;
  confidence: "high" | "medium" | "low";
  nutritionPer100g: FoodNutritionPer100g;
}

export interface PlateScanResponse {
  dishTitle: string;
  notes: string;
  items: DetectedPlateItem[];
}
