import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuth } from "@/lib/auth";
import { isDatabaseConfigured } from "@/lib/env";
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
      { error: "Tu dois être connecté pour enregistrer une photo personnelle." },
      { status: 401 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Payload JSON invalide." }, { status: 400 });
  }

  const parsed = uploadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Paramètres photo invalides." },
      { status: 400 },
    );
  }

  const safeUserId = session.user.id.replace(/[^a-zA-Z0-9_-]/g, "_");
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
