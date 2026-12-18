import { NextResponse } from "next/server";
import { z } from "zod";
import { guardApiRequest, readJsonBodyWithLimit } from "@/lib/security";

const requestSchema = z.object({
  periodDays: z.number().int().positive(),
  trackedDaysCount: z.number().int().min(0),
  goals: z.object({
    mode: z.enum(["deficit", "maintenance", "surplus"]),
    targetCalories: z.number(),
    targetProteinG: z.number(),
    targetCarbsG: z.number(),
    targetFatG: z.number(),
    targetFiberG: z.number(),
    targetWaterMl: z.number(),
  }),
  avgCalories: z.number(),
  avgProtein: z.number(),
  avgCarbs: z.number(),
  avgFat: z.number(),
  avgWaterMl: z.number(),
  weightDeltaKg: z.number().nullable(),
  weeklyWeightRateKg: z.number().nullable(),
  deficiencies: z.array(z.string()).default([]),
  excesses: z.array(z.string()).default([]),
});

const aiCoachSchema = z.object({
  headline: z.string().min(1),
  diagnosis: z.string().min(1),
  actionPlan: z.array(z.string()).min(1).max(4),
  recommendedFoods: z.array(z.string()).max(5).default([]),
  suggestedGoalPatch: z
    .object({
      targetCalories: z.number().min(1200).max(5000).optional(),
      targetProteinG: z.number().min(50).max(300).optional(),
      targetWaterMl: z.number().min(1200).max(5000).optional(),
    })
    .nullable()
    .optional(),
});

/**
 * Agent #4 : Coach Bilan & Ajustement Automatique.
 * Croise courbe de poids, calories réelles et carences micronutriments
 * pour proposer un ajustement chiffré en 1 clic.
 */
export async function POST(request: Request) {
  const guard = await guardApiRequest(request, {
    bucket: "ai:coach-review",
    rateLimit: { max: 15, windowMs: 60_000 },
    requireAuth: true,
    checkCsrf: true,
    requireOriginInProd: true,
  });
  if (!guard.ok) return guard.response;

  const bodyRes = await readJsonBodyWithLimit(request, 128 * 1024);
  if (!bodyRes.ok) return bodyRes.response;

  const parsed = requestSchema.safeParse(bodyRes.data);
  if (!parsed.success) {
    return NextResponse.json({ error: "Données stats invalides." }, { status: 400 });
  }

  const d = parsed.data;
  const apiKey = process.env.GEMINI_API_KEY?.trim();

  if (apiKey) {
    const prompt = `Tu es un coach diététicien-nutritionniste expert pour EatScanAI.
Analyse le bilan des ${d.periodDays} derniers jours (${d.trackedDaysCount} jours renseignés) :
- Mode : ${d.goals.mode}
- Objectif actuel : ${d.goals.targetCalories} kcal, P ${d.goals.targetProteinG}g, G ${d.goals.targetCarbsG}g, L ${d.goals.targetFatG}g, Eau ${d.goals.targetWaterMl} ml
- Moyennes réelles : ${d.avgCalories} kcal, P ${d.avgProtein}g, G ${d.avgCarbs}g, L ${d.avgFat}g, Eau ${d.avgWaterMl} ml
- Évolution poids : ${d.weightDeltaKg !== null ? `${d.weightDeltaKg} kg` : "non renseigné"} (rythme : ${d.weeklyWeightRateKg !== null ? `${d.weeklyWeightRateKg} kg/sem` : "inconnu"})
- Carences détectées (<60% VNR) : ${d.deficiencies.join(", ") || "aucune"}
- Excès détectés (>100% plafond) : ${d.excesses.join(", ") || "aucun"}

Donne un bilan clair, motivant et chiffré en français. Si un ajustement d'objectif est pertinent (ex: plateau en déficit ou perte trop rapide > 1kg/sem), propose un "suggestedGoalPatch", sinon mets null.

Réponds UNIQUEMENT en JSON valide :
{
  "headline": "Titre court du bilan (ex: Progression solide, légère carence en Vitamine D)",
  "diagnosis": "Analyse en 2 phrases claires",
  "actionPlan": ["Action concrète 1", "Action concrète 2", "Action concrète 3"],
  "recommendedFoods": ["Saumon (Vit. D & Oméga-3)", "Épinards (Magnésium)"],
  "suggestedGoalPatch": { "targetCalories": 1850, "targetProteinG": 145 } ou null
}`;

    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              responseMimeType: "application/json",
              temperature: 0.3,
            },
          }),
          signal: AbortSignal.timeout(15000),
        },
      );

      if (res.ok) {
        const data = (await res.json()) as {
          candidates?: Array<{
            content?: { parts?: Array<{ text?: string }> };
          }>;
        };
        const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (rawText) {
          const validated = aiCoachSchema.safeParse(JSON.parse(rawText));
          if (validated.success) {
            return NextResponse.json({
              engine: "gemini",
              ...validated.data,
            });
          }
        }
      }
    } catch {
      // Fallback local ci-dessous
    }
  }

  // Fallback déterministe intelligent
  const actionPlan: string[] = [];
  let suggestedGoalPatch: {
    targetCalories?: number;
    targetProteinG?: number;
    targetWaterMl?: number;
  } | null = null;

  if (d.avgProtein > 0 && d.avgProtein < d.goals.targetProteinG * 0.85) {
    actionPlan.push(
      `Augmente tes protéines d'environ +${Math.round(d.goals.targetProteinG - d.avgProtein)} g/j (skyr, poulet, œufs ou whey).`,
    );
  }
  if (
    d.goals.mode === "deficit" &&
    d.weeklyWeightRateKg !== null &&
    d.weeklyWeightRateKg > -0.15
  ) {
    const nextKcal = Math.max(1350, d.goals.targetCalories - 120);
    suggestedGoalPatch = { targetCalories: nextKcal };
    actionPlan.push(
      `Plateau détecté : un léger ajustement à ${nextKcal} kcal/j relancera la perte de gras.`,
    );
  }
  if (d.deficiencies.length > 0) {
    actionPlan.push(
      `Renforce tes apports en ${d.deficiencies.slice(0, 3).join(", ")} cette semaine.`,
    );
  }
  if (actionPlan.length === 0) {
    actionPlan.push(
      "Continue sur cette lancée : ta régularité est la clé pour atteindre ton objectif.",
    );
  }

  return NextResponse.json({
    engine: "local",
    headline:
      d.trackedDaysCount === 0
        ? "Commence à enregistrer tes repas pour un bilan détaillé"
        : `Bilan sur ${d.trackedDaysCount} jour(s) suivi(s)`,
    diagnosis:
      d.trackedDaysCount === 0
        ? "Dès que tu auras saisi quelques journées et pesées, le coach analysera ta courbe de poids et tes micronutriments."
        : `Ta moyenne est de ${d.avgCalories} kcal/j (objectif ${d.goals.targetCalories} kcal) avec ${d.avgProtein} g de protéines.`,
    actionPlan,
    recommendedFoods:
      d.deficiencies.length > 0
        ? [
            "Saumon (Oméga-3 & Vitamine D)",
            "Épinards & Brocoli (Magnésium, Fer, Vit. K)",
            "Kiwi & Poivron rouge (Vitamine C)",
          ]
        : [],
    suggestedGoalPatch,
  });
}
