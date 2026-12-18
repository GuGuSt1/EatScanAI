import { NextResponse } from "next/server";
import { z } from "zod";
import { isDatabaseConfigured } from "@/lib/env";
import { guardApiRequest, readJsonBodyWithLimit } from "@/lib/security";
import { saveUploadedRecipePhoto } from "@/modules/recipes/photo-storage";

const uploadSchema = z.object({
  recipeId: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .regex(/^[a-z0-9_-]+$/i, "ID recette invalide"),
  photoDataUrl: z.string().min(50).max(500_000),
});

/**
 * POST /api/recipes/photo
 * Enregistre la photo personnelle compressée (WebP/JPEG/PNG <= 350 Ko)
 * d'une recette utilisateur connectée et retourne son URL binaire cacheable.
 */
export async function POST(request: Request) {
  const guard = await guardApiRequest(request, {
    bucket: "recipes:photo:upload",
    rateLimit: { max: 15, windowMs: 60_000 },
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
      { error: "Tu dois être connecté pour enregistrer une photo personnelle." },
      { status: 401 },
    );
  }

  const bodyRes = await readJsonBodyWithLimit(request, 600 * 1024);
  if (!bodyRes.ok) return bodyRes.response;

  const parsed = uploadSchema.safeParse(bodyRes.data);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Paramètres photo invalides." },
      { status: 400 },
    );
  }

  const safeUserId = guard.userId.replace(/[^a-zA-Z0-9_-]/g, "_");
  const storageKey = `user-${safeUserId}-${parsed.data.recipeId}`;

  const ok = await saveUploadedRecipePhoto(storageKey, parsed.data.photoDataUrl);
  if (!ok) {
    return NextResponse.json(
      {
        error:
          "Format ou taille d'image invalide (max 350 Ko, WebP/JPEG/PNG).",
      },
      { status: 400 },
    );
  }

  return NextResponse.json({
    imageUrl: `/api/recipes/photo/${encodeURIComponent(storageKey)}?v=${Date.now()}`,
  });
}
