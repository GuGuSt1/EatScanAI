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
import { user } from "./auth";
import { foods } from "./foods";

export const recipes = pgTable(
  "recipes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    servings: real("servings").notNull().default(1),
    /** Poids final après cuisson (optionnel, sinon somme des poids crus) */
    cookedWeightGrams: real("cooked_weight_grams"),
    /** Profil calculé pour 100g de recette finale */
    nutritionPer100g: jsonb("nutrition_per_100g")
      .$type<NutritionTotals>()
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("recipes_user_idx").on(table.userId)],
);

export const recipeIngredients = pgTable(
  "recipe_ingredients",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    recipeId: uuid("recipe_id")
      .notNull()
      .references(() => recipes.id, { onDelete: "cascade" }),
    foodId: uuid("food_id")
      .notNull()
      .references(() => foods.id, { onDelete: "restrict" }),
    quantityGrams: real("quantity_grams").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (table) => [index("recipe_ingredients_recipe_idx").on(table.recipeId)],
);
