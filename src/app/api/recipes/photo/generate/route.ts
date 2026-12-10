import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuth } from "@/lib/auth";
import { isDatabaseConfigured } from "@/lib/env";
import { generateOrQueueRecipePhoto } from "@/modules/recipes/photo-generator";

const generateSchema = z.object({
  recipeId: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .regex(/^[a-z0-9_-]+$/i, "ID recette invalide"),
  name: z.string().trim().min(2).max(120),
  ingredients: z.array(z.string().trim().min(1)).max(15).default([]),
  mealType: z.enum(["breakfast", "lunch", "dinner", "snack"]).optional(),
});

/**
 * POST /api/recipes/photo/generate
 * Génère une photo IA pour une recette personnelle sans photo, ou la place
 * en file d'attente différée (traitée sous 24h par le cron quotidien).
 */
export async function POST(request: Request) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: "Base de données PostgreSQL non configurée." },
      { status: 503 },
    );
  }

  let session;
  try {
    session = await getAuth().api.getSession({ headers: await headers() });
  } catch {
    session = null;
  }

  if (!session?.user?.id) {
    return NextResponse.json(
      { error: "Tu dois être connecté pour générer une photo." },
      { status: 401 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Payload JSON invalide." }, { status: 400 });
  }

  const parsed = generateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Paramètres de génération photo invalides." },
      { status: 400 },
    );
  }

  const safeUserId = session.user.id.replace(/[^a-zA-Z0-9_-]/g, "_");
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
