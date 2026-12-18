import { NextResponse } from "next/server";
import { isDatabaseConfigured } from "@/lib/env";
import {
  getAuthenticatedUser,
  guardApiRequest,
  isSafeImageUrl,
} from "@/lib/security";
import { getStoredRecipePhoto } from "@/modules/recipes/photo-storage";
import { RECIPE_PHOTO_ID_REGEX } from "@/modules/recipes/photo-validation";

/**
 * GET /api/recipes/photo/[id]
 * Sert directement le binaire de la photo stockée en base avec contrôle d'accès
 * anti-IDOR sur les photos privées `user-*`.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const guard = await guardApiRequest(request, {
    bucket: "recipes:photo:get",
    rateLimit: { max: 120, windowMs: 60_000 },
  });
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  if (!RECIPE_PHOTO_ID_REGEX.test(id)) {
    return NextResponse.json(
      { error: "Identifiant invalide." },
      { status: 400 },
    );
  }

  const isPrivateUserPhoto = id.startsWith("user-");
  if (isPrivateUserPhoto) {
    const user = await getAuthenticatedUser();
    if (!user && isDatabaseConfigured()) {
      return NextResponse.json(
        { error: "Authentification requise." },
        { status: 401 },
      );
    }
    if (!user) {
      return NextResponse.json(
        { error: "Accès non autorisé." },
        { status: 401 },
      );
    }
    const safeUserId = user.id.replace(/[^a-zA-Z0-9_-]/g, "_");
    if (!id.startsWith(`user-${safeUserId}-`)) {
      return NextResponse.json(
        { error: "Accès interdit à cette ressource." },
        { status: 403 },
      );
    }
  }

  const stored = await getStoredRecipePhoto(id);
  if (!stored) {
    return new Response("Not Found", {
      status: 404,
      headers: { "Cache-Control": "no-store" },
    });
  }

  if ("redirectUrl" in stored) {
    if (!isSafeImageUrl(stored.redirectUrl)) {
      return new Response("Not Found", {
        status: 404,
        headers: { "Cache-Control": "no-store" },
      });
    }
    return NextResponse.redirect(stored.redirectUrl, 302);
  }

  return new Response(new Uint8Array(stored.buffer), {
    status: 200,
    headers: {
      "Content-Type": stored.mimeType,
      "Cache-Control": isPrivateUserPhoto
        ? "private, max-age=31536000, immutable"
        : "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
