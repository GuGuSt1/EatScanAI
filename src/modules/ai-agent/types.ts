import { z } from "zod";
import type { FoodNutritionPer100g, NutrientKey } from "@/modules/nutrition";

export type EnrichmentStatus = "idle" | "loading" | "done" | "error";

export interface EnrichedFoodIntel {
  /** Mode utilisé par l'agent : 'gemini' (IA complète) ou 'local' (analyseur règles sans clé API) */
  engine: "gemini" | "local";
  /** Score nutritionnel global pour un régime (1 à 10) */
  dietScore: number;
  /** Indice glycémique estimé */
  glycemicIndex: "low" | "moderate" | "high" | "unknown";
  /** Indice de satiété estimé */
  satietyIndex: "low" | "moderate" | "high";
  /** Classification NOVA estimée (1 = brut, 4 = ultra-transformé) */
  novaGroup: 1 | 2 | 3 | 4;
  /** Résumé court en 1 phrase */
  summary: string;
  /** Points forts nutritionnels */
  strengths: string[];
  /** Points de vigilance pour le régime */
  warnings: string[];
  /** Allergènes potentiels détectés */
  allergens: string[];
  /** Conseil pratique du coach IA */
  coachTip: string;
  /** Nombre de nutriments complétés par l'agent */
  enrichedNutrientCount: number;
  /** Étapes exécutées par l'agent */
  agentSteps: string[];
  enrichedAt: string;
}

export interface EnrichFoodRequest {
  foodId: string;
  name: string;
  brand?: string | null;
  category?: string | null;
  barcode?: string | null;
  baseUnit: "g" | "ml";
  quantityGrams: number;
  existingNutritionPer100g?: Partial<FoodNutritionPer100g>;
}

export interface EnrichFoodResponse {
  foodId: string;
  mergedNutritionPer100g: FoodNutritionPer100g;
  newlyFilledNutrients: NutrientKey[];
  intel: EnrichedFoodIntel;
}

export const enrichFoodRequestSchema = z.object({
  foodId: z.string().min(1),
  name: z.string().trim().min(1).max(200),
  brand: z.string().nullable().optional(),
  category: z.string().nullable().optional(),
  barcode: z.string().nullable().optional(),
  baseUnit: z.enum(["g", "ml"]).default("g"),
  quantityGrams: z.number().positive().default(100),
  existingNutritionPer100g: z
    .record(z.string(), z.number().min(0).nullable())
    .optional(),
});
