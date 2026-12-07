import {
  index,
  integer,
  jsonb,
  pgTable,
  real,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import type { NutritionTotals } from "@/modules/nutrition";
import type { RecipeIngredient } from "@/modules/recipes/types";
import { user } from "./auth";
import { mealTypeEnum } from "./diary";

/**
 * Recettes publiées par les utilisateurs connectés après validation par l'IA.
 * Éligibles à la bibliothèque communautaire et aux "Idées de repas du jour".
 */
export const communityRecipes = pgTable(
  "community_recipes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    authorId: text("author_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    authorName: text("author_name").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    mealType: mealTypeEnum("meal_type").notNull().default("lunch"),
    prepMinutes: integer("prep_minutes").notNull().default(15),
    servings: real("servings").notNull().default(1),
    cookedWeightGrams: real("cooked_weight_grams"),
    rawWeightGrams: real("raw_weight_grams").notNull(),
    effectiveWeightGrams: real("effective_weight_grams").notNull(),
    ingredients: jsonb("ingredients").$type<RecipeIngredient[]>().notNull(),
    steps: jsonb("steps").$type<string[]>().notNull().default([]),
    tags: jsonb("tags").$type<string[]>().notNull().default([]),
    totalNutrition: jsonb("total_nutrition")
      .$type<NutritionTotals>()
      .notNull(),
    per100g: jsonb("per100g").$type<NutritionTotals>().notNull(),
    aiScore: real("ai_score").notNull().default(8),
    aiReviewNote: text("ai_review_note"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("community_recipes_meal_type_idx").on(table.mealType),
    index("community_recipes_created_at_idx").on(table.createdAt),
  ],
);
