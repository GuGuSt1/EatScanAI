import { NextResponse } from "next/server";
import { z } from "zod";
import {
  findAndStoreRecipePhoto,
  getStoredRecipePhotos,
} from "@/modules/recipes/photo-finder";

const requestSchema = z.object({
  recipeId: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .regex(/^[a-z0-9:_-]+$/i, "ID recette invalide"),
  recipeName: z.string().trim().min(2).max(150),
  ingredients: z.array(z.string()).max(15).default([]),
});

/**
 * GET /api/ai/meal-photo?ids=id1,id2,...
 * Charge en 1 seule requête toutes les photos déjà trouvées et stockées en base PostgreSQL.
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const rawIds = searchParams.get("ids") ?? "";
  const ids = rawIds
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
    .slice(0, 100);

  const photos = await getStoredRecipePhotos(ids);
  return NextResponse.json({ photos });
}

/**
 * POST /api/ai/meal-photo
 * Trouve une vraie photo culinaire correspondant au plat grâce à l'IA textuelle (Gemini 3.5 Flash)
 * + Wikimedia Commons (100% gratuit), puis la sauvegarde définitivement en base PostgreSQL.
 */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Payload JSON invalide." }, { status: 400 });
  }

  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Paramètres recette invalides." },
      { status: 400 },
    );
  }

  const result = await findAndStoreRecipePhoto(parsed.data);
  if (!result) {
    return NextResponse.json(
      { error: "PHOTO_NOT_FOUND", message: "Aucune photo correspondante trouvée." },
      { status: 404 },
    );
  }

  return NextResponse.json(result);
}
