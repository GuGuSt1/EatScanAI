import { NextResponse } from "next/server";
import { z } from "zod";
import { isDatabaseConfigured } from "@/lib/env";
import { guardApiRequest, readJsonBodyWithLimit } from "@/lib/security";
import { generateOrQueueRecipePhoto } from "@/modules/recipes/photo-generator";

const generateSchema = z.object({
  recipeId: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .regex(/^[a-z0-9_-]+$/i, "ID recette invalide"),
  name: z.string().trim().min(2).max(120),
  ingredients: z.array(z.string().trim().min(1).max(80)).max(15).default([]),
  mealType: z.enum(["breakfast", "lunch", "dinner", "snack"]).optional(),
});

/**
 * POST /api/recipes/photo/generate
 * Génère une photo IA pour une recette personnelle sans photo, ou la place
 * en file d'attente différée (traitée sous 24h par le cron quotidien).
 */
export async function POST(request: Request) {
  const guard = await guardApiRequest(request, {
    bucket: "recipes:photo:generate",
    rateLimit: { max: 10, windowMs: 10 * 60_000 },
    requireAuth: true,
    checkCsrf: true,
    requireOriginInProd: true,
  });
  if (!guard.ok) return guard.response;

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: "Base de données PostgreSQL non configurée." },
      { status: 503 },
    );
  }

  if (!guard.userId) {
    return NextResponse.json(
      { error: "Tu dois être connecté pour générer une photo." },
      { status: 401 },
    );
  }

  const bodyRes = await readJsonBodyWithLimit(request, 64 * 1024);
  if (!bodyRes.ok) return bodyRes.response;

  const parsed = generateSchema.safeParse(bodyRes.data);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Paramètres de génération photo invalides." },
      { status: 400 },
    );
  }

  const safeUserId = guard.userId.replace(/[^a-zA-Z0-9_-]/g, "_");
  const storageKey = `user-${safeUserId}-${parsed.data.recipeId}`;

  const result = await generateOrQueueRecipePhoto({
    recipeId: storageKey,
    name: parsed.data.name,
    ingredients: parsed.data.ingredients,
    mealType: parsed.data.mealType,
  });

  return NextResponse.json({
    status: result.status,
    imageUrl: result.imageUrl,
  });
}
