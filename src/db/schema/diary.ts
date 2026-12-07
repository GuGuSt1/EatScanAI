import {
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  real,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import type { NutritionTotals } from "@/modules/nutrition";
import { user } from "./auth";
import { foods } from "./foods";
import { recipes } from "./recipes";

export const mealTypeEnum = pgEnum("meal_type", [
  "breakfast",
  "lunch",
  "dinner",
  "snack",
]);

export const mealItemEntryMethodEnum = pgEnum("meal_item_entry_method", [
  "search",
  "barcode",
  "ai_photo",
  "manual",
  "recipe",
]);

export const mealLogs = pgTable(
  "meal_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** Date calendaire locale au format YYYY-MM-DD */
    logDate: date("log_date", { mode: "string" }).notNull(),
    mealType: mealTypeEnum("meal_type").notNull(),
    notes: text("notes"),
    loggedAt: timestamp("logged_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("meal_logs_user_date_idx").on(table.userId, table.logDate),
  ],
);

export const mealItems = pgTable(
  "meal_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    mealLogId: uuid("meal_log_id")
      .notNull()
      .references(() => mealLogs.id, { onDelete: "cascade" }),
    foodId: uuid("food_id").references(() => foods.id, { onDelete: "set null" }),
    recipeId: uuid("recipe_id").references(() => recipes.id, {
      onDelete: "set null",
    }),
    entryMethod: mealItemEntryMethodEnum("entry_method")
      .notNull()
      .default("search"),
    /** Nom figé de l'aliment/plat consommé */
    label: text("label").notNull(),
    brand: text("brand"),
    quantityGrams: real("quantity_grams").notNull(),
    servingLabel: text("serving_label"),
    /**
     * Snapshot figé des apports calculés au moment de la saisie.
     * Préserve l'exactitude historique même si l'aliment source est modifié.
     */
    nutritionSnapshot: jsonb("nutrition_snapshot")
      .$type<NutritionTotals>()
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("meal_items_meal_log_idx").on(table.mealLogId)],
);

export const waterLogs = pgTable(
  "water_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    logDate: date("log_date", { mode: "string" }).notNull(),
    amountMl: integer("amount_ml").notNull(),
    loggedAt: timestamp("logged_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("water_logs_user_date_idx").on(table.userId, table.logDate),
  ],
);
