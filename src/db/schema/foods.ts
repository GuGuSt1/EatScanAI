import {
  index,
  jsonb,
  pgEnum,
  pgTable,
  real,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import type { FoodNutritionPer100g } from "@/modules/nutrition";
import { user } from "./auth";

export const foodSourceEnum = pgEnum("food_source", [
  "ciqual",
  "fastfood",
  "openfoodfacts",
  "custom",
  "ai_estimated",
]);

export const foods = pgTable(
  "foods",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    /** Propriétaire pour les aliments personnalisés (`null` = catalogue partagé Ciqual/OFF) */
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    source: foodSourceEnum("source").notNull().default("custom"),
    externalId: text("external_id"),
    barcode: text("barcode"),
    name: text("name").notNull(),
    brand: text("brand"),
    category: text("category"),
    /** Unité de référence : 'g' ou 'ml' */
    baseUnit: text("base_unit").notNull().default("g"),
    defaultServingGrams: real("default_serving_grams").notNull().default(100),
    defaultServingLabel: text("default_serving_label").default("1 portion (100 g)"),
    /** Colonnes clés dénormalisées pour tri/recherche SQL rapide */
    caloriesPer100g: real("calories_per_100g").notNull().default(0),
    proteinPer100g: real("protein_per_100g").notNull().default(0),
    carbsPer100g: real("carbs_per_100g").notNull().default(0),
    fatPer100g: real("fat_per_100g").notNull().default(0),
    /** Profil nutritionnel complet (38 nutriments : macros, acides gras, minéraux, vitamines) */
    nutritionPer100g: jsonb("nutrition_per_100g")
      .$type<FoodNutritionPer100g>()
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("foods_name_idx").on(table.name),
    index("foods_barcode_idx").on(table.barcode),
    index("foods_user_idx").on(table.userId),
    index("foods_source_external_idx").on(table.source, table.externalId),
  ],
);
