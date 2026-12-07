import { jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { user } from "./auth";

/**
 * Table de synchronisation cloud complète par utilisateur (1 ligne par compte).
 * Stocke dans ta base Neon PostgreSQL l'ensemble de tes données EatScanAI
 * (journal, eau, aliments perso, objectifs, plan semaine, recettes, favoris, poids, profil).
 */
export const userAppState = pgTable("user_app_state", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  diary: jsonb("diary").$type<Record<string, unknown> | null>().default(null),
  weeklyPlan: jsonb("weekly_plan").$type<unknown[]>().default([]),
  recipes: jsonb("recipes").$type<unknown[]>().default([]),
  favoriteRecipeIds: jsonb("favorite_recipe_ids").$type<string[]>().default([]),
  weightLog: jsonb("weight_log").$type<unknown[]>().default([]),
  onboardingProfile: jsonb("onboarding_profile")
    .$type<Record<string, unknown> | null>()
    .default(null),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});
