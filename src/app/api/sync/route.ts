import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb, userAppState } from "@/db";
import { isDatabaseConfigured } from "@/lib/env";
import { guardApiRequest, readJsonBodyWithLimit } from "@/lib/security";

const syncPayloadSchema = z.object({
  diary: z.record(z.string(), z.unknown()).nullable().optional(),
  weeklyPlan: z.array(z.unknown()).max(400).optional(),
  recipes: z.array(z.unknown()).max(200).optional(),
  favoriteRecipeIds: z.array(z.string().max(120)).max(500).optional(),
  weightLog: z.array(z.unknown()).max(2000).optional(),
  onboardingProfile: z.record(z.string(), z.unknown()).nullable().optional(),
});

/**
 * Récupère toutes les données sauvegardées de l'utilisateur connecté depuis PostgreSQL.
 */
export async function GET(request: Request) {
  const guard = await guardApiRequest(request, {
    bucket: "sync:get",
    rateLimit: { max: 60, windowMs: 60_000 },
    requireAuth: true,
  });
  if (!guard.ok) return guard.response;

  const userId = guard.userId;
  if (!userId || !isDatabaseConfigured()) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  try {
    const db = getDb();
    const rows = await db
      .select()
      .from(userAppState)
      .where(eq(userAppState.userId, userId))
      .limit(1);

    const state = rows[0] ?? null;
    return NextResponse.json({ state });
  } catch {
    return NextResponse.json(
      { error: "Erreur lecture base PostgreSQL." },
      { status: 500 },
    );
  }
}

/**
 * Sauvegarde (upsert) toutes les données EatScanAI de l'utilisateur connecté dans PostgreSQL.
 */
export async function PUT(request: Request) {
  const guard = await guardApiRequest(request, {
    bucket: "sync:put",
    rateLimit: { max: 30, windowMs: 60_000 },
    requireAuth: true,
    checkCsrf: true,
    requireOriginInProd: true,
  });
  if (!guard.ok) return guard.response;

  const userId = guard.userId;
  if (!userId || !isDatabaseConfigured()) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  const bodyRes = await readJsonBodyWithLimit(request, 2 * 1024 * 1024);
  if (!bodyRes.ok) return bodyRes.response;

  const parsed = syncPayloadSchema.safeParse(bodyRes.data);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Payload de synchronisation invalide." },
      { status: 400 },
    );
  }

  try {
    const db = getDb();
    const now = new Date();
    const values = {
      userId,
      diary: parsed.data.diary ?? null,
      weeklyPlan: parsed.data.weeklyPlan ?? [],
      recipes: parsed.data.recipes ?? [],
      favoriteRecipeIds: parsed.data.favoriteRecipeIds ?? [],
      weightLog: parsed.data.weightLog ?? [],
      onboardingProfile: parsed.data.onboardingProfile ?? null,
      updatedAt: now,
    };

    await db
      .insert(userAppState)
      .values(values)
      .onConflictDoUpdate({
        target: userAppState.userId,
        set: {
          diary: values.diary,
          weeklyPlan: values.weeklyPlan,
          recipes: values.recipes,
          favoriteRecipeIds: values.favoriteRecipeIds,
          weightLog: values.weightLog,
          onboardingProfile: values.onboardingProfile,
          updatedAt: now,
        },
      });

    return NextResponse.json({ ok: true, updatedAt: now.toISOString() });
  } catch {
    return NextResponse.json(
      { error: "Erreur sauvegarde base PostgreSQL." },
      { status: 500 },
    );
  }
}
