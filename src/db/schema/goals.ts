import {
  integer,
  jsonb,
  pgEnum,
  pgTable,
  real,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import type { NutrientKey } from "@/modules/nutrition";
import { user } from "./auth";

export const biologicalSexEnum = pgEnum("biological_sex", ["male", "female"]);

export const activityLevelEnum = pgEnum("activity_level", [
  "sedentary",
  "light",
  "moderate",
  "active",
  "very_active",
]);

export const userGoals = pgTable("user_goals", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  sex: biologicalSexEnum("sex"),
  birthYear: integer("birth_year"),
  heightCm: real("height_cm"),
  weightKg: real("weight_kg"),
  activityLevel: activityLevelEnum("activity_level").default("moderate"),
  targetCalories: integer("target_calories").notNull().default(2000),
  targetProteinG: real("target_protein_g").notNull().default(120),
  targetCarbsG: real("target_carbs_g").notNull().default(220),
  targetFatG: real("target_fat_g").notNull().default(70),
  targetFiberG: real("target_fiber_g").notNull().default(30),
  targetWaterMl: integer("target_water_ml").notNull().default(2500),
  /** Surcharges personnalisées pour n'importe quel micronutriment */
  customNutrientTargets: jsonb("custom_nutrient_targets")
    .$type<Partial<Record<NutrientKey, number | null>>>()
    .default({}),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});
