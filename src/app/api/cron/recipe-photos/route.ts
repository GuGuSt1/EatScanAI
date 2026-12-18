import { NextResponse } from "next/server";
import { isDatabaseConfigured } from "@/lib/env";
import { safeCompareSecret } from "@/lib/security";
import { processPendingRecipePhotoJobs } from "@/modules/recipes/photo-generator";

/**
 * GET /api/cron/recipe-photos
 * Cron quotidien Vercel (03:00 UTC) : génère les photos IA en attente
 * via Cloudflare FLUX.1-schnell (tier gratuit quotidien) ou Gemini Image.
 */
export async function GET(request: Request) {
  const expectedSecret = process.env.CRON_SECRET?.trim();
  if (!expectedSecret && process.env.NODE_ENV === "production") {
    return NextResponse.json(
      { error: "CRON_SECRET non configuré." },
      { status: 401 },
    );
  }

  if (expectedSecret) {
    const authHeader = request.headers.get("authorization") ?? "";
    const bearer = authHeader.startsWith("Bearer ")
      ? authHeader.slice("Bearer ".length)
      : "";
    if (!safeCompareSecret(bearer, expectedSecret)) {
      return NextResponse.json({ error: "Non autorisé." }, { status: 401 });
    }
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json({
      ok: true,
      skipped: true,
      reason: "DATABASE_URL non configuré",
    });
  }

  const summary = await processPendingRecipePhotoJobs({
    maxJobs: 6,
    timeBudgetMs: 8_000,
  });

  return NextResponse.json({
    ok: true,
    ...summary,
  });
}
