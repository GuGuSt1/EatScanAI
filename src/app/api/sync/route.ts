import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb, userAppState } from "@/db";
import { getAuth } from "@/lib/auth";
import { isDatabaseConfigured } from "@/lib/env";

const syncPayloadSchema = z.object({
  diary: z.record(z.string(), z.unknown()).nullable().optional(),
  weeklyPlan: z.array(z.unknown()).optional(),
  recipes: z.array(z.unknown()).optional(),
  favoriteRecipeIds: z.array(z.string()).optional(),
  weightLog: z.array(z.unknown()).optional(),
  onboardingProfile: z.record(z.string(), z.unknown()).nullable().optional(),
});

async function getAuthenticatedUserId(): Promise<string | null> {
  if (!isDatabaseConfigured()) return null;
  try {
    const session = await getAuth().api.getSession({
      headers: await headers(),
    });
    return session?.user?.id ?? null;
  } catch {
    return null;
  }
}

/**
 * Récupère toutes les données sauvegardées de l'utilisateur connecté depuis PostgreSQL.
 */
export async function GET() {
  const userId = await getAuthenticatedUserId();
  if (!userId) {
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
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON invalide." }, { status: 400 });
  }

  const parsed = syncPayloadSchema.safeParse(body);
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
