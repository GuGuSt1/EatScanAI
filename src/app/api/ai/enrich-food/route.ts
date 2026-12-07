import { NextResponse } from "next/server";
import {
  enrichFoodRequestSchema,
  runNutritionEnrichmentAgent,
} from "@/modules/ai-agent";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Payload JSON invalide." },
      { status: 400 },
    );
  }

  const parsed = enrichFoodRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Paramètres d'enrichissement invalides." },
      { status: 400 },
    );
  }

  const result = await runNutritionEnrichmentAgent(parsed.data);
  return NextResponse.json(result);
}
