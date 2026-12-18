import { NextResponse } from "next/server";
import { guardApiRequest, readJsonBodyWithLimit } from "@/lib/security";
import {
  enrichFoodRequestSchema,
  runNutritionEnrichmentAgent,
} from "@/modules/ai-agent";

export async function POST(request: Request) {
  const guard = await guardApiRequest(request, {
    bucket: "ai:enrich-food",
    rateLimit: { max: 40, windowMs: 60_000 },
    requireAuth: true,
    checkCsrf: true,
    requireOriginInProd: true,
  });
  if (!guard.ok) return guard.response;

  const bodyRes = await readJsonBodyWithLimit(request, 128 * 1024);
  if (!bodyRes.ok) return bodyRes.response;

  const parsed = enrichFoodRequestSchema.safeParse(bodyRes.data);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Paramètres d'enrichissement invalides." },
      { status: 400 },
    );
  }

  const result = await runNutritionEnrichmentAgent(parsed.data);
  return NextResponse.json(result);
}
