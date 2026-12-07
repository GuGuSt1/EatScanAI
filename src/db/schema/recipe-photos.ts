import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

/**
 * Cache permanent des photos culinaires générées par l'IA (1 seule génération par recette).
 * Fonctionne aussi bien en local que sur Vercel Serverless.
 */
export const recipePhotos = pgTable("recipe_photos", {
  recipeId: text("recipe_id").primaryKey(),
  imageDataUrl: text("image_data_url").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
