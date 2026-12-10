import { NextResponse } from "next/server";
import { getStoredRecipePhoto } from "@/modules/recipes/photo-storage";
import { RECIPE_PHOTO_ID_REGEX } from "@/modules/recipes/photo-validation";

/**
 * GET /api/recipes/photo/[id]
 * Sert directement le binaire de la photo stockée en base avec cache immuable.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!RECIPE_PHOTO_ID_REGEX.test(id)) {
    return NextResponse.json({ error: "Identifiant invalide." }, { status: 400 });
  }

  const stored = await getStoredRecipePhoto(id);
  if (!stored) {
    return new Response("Not Found", {
      status: 404,
      headers: { "Cache-Control": "no-store" },
    });
  }

  if ("redirectUrl" in stored) {
    return NextResponse.redirect(stored.redirectUrl, 302);
  }

  return new Response(new Uint8Array(stored.buffer), {
    status: 200,
    headers: {
      "Content-Type": stored.mimeType,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
