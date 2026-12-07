import { z } from "zod";
import {
  fetchOpenFoodFactsByBarcode,
  searchOpenFoodFacts,
} from "@/modules/foods";
import {
  NUTRIENT_KEYS,
  emptyFoodNutrition,
  type FoodNutritionPer100g,
  type NutrientKey,
} from "@/modules/nutrition";
import type {
  EnrichFoodRequest,
  EnrichFoodResponse,
  EnrichedFoodIntel,
} from "./types";

const geminiEnrichmentSchema = z.object({
  missingNutrientsPer100g: z
    .record(z.string(), z.number().min(0).nullable())
    .default({}),
  dietScore: z.number().min(1).max(10),
  glycemicIndex: z.enum(["low", "moderate", "high", "unknown"]),
  satietyIndex: z.enum(["low", "moderate", "high"]),
  novaGroup: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  summary: z.string().min(1),
  strengths: z.array(z.string()).max(4),
  warnings: z.array(z.string()).max(4),
  allergens: z.array(z.string()).max(6),
  coachTip: z.string().min(1),
});

/**
 * Fusionne les données existantes dans un profil complet 38 nutriments.
 */
export function normalizeExistingNutrition(
  existing?: Partial<FoodNutritionPer100g>,
): FoodNutritionPer100g {
  const base = emptyFoodNutrition();
  if (!existing) return base;
  for (const key of NUTRIENT_KEYS) {
    const val = existing[key];
    if (typeof val === "number" && Number.isFinite(val) && val >= 0) {
      base[key] = val;
    }
  }
  return base;
}

/**
 * Détecte quels nutriments parmi les 38 du référentiel sont encore manquants (`null`).
 */
export function detectMissingNutrients(
  profile: FoodNutritionPer100g,
): NutrientKey[] {
  return NUTRIENT_KEYS.filter((key) => profile[key] === null);
}

/**
 * Complète uniquement les champs `null` sans jamais écraser les valeurs déjà vérifiées.
 */
export function mergeOnlyMissingNutrients(
  base: FoodNutritionPer100g,
  additions: Partial<Record<string, number | null>>,
): { merged: FoodNutritionPer100g; newlyFilled: NutrientKey[] } {
  const merged: FoodNutritionPer100g = { ...base };
  const newlyFilled: NutrientKey[] = [];

  for (const key of NUTRIENT_KEYS) {
    if (merged[key] !== null) continue;
    const candidate = additions[key];
    if (
      typeof candidate === "number" &&
      Number.isFinite(candidate) &&
      candidate >= 0
    ) {
      merged[key] = Math.round(candidate * 100) / 100;
      newlyFilled.push(key);
    }
  }

  return { merged, newlyFilled };
}

/**
 * Analyseur nutritionnel déterministe (fallback instantané lorsque GEMINI_API_KEY
 * n'est pas encore configurée, ou en secours si l'API est indisponible).
 */
export function buildLocalRuleBasedIntel(
  request: EnrichFoodRequest,
  nutrition: FoodNutritionPer100g,
  enrichedCount: number,
  agentSteps: string[],
): EnrichedFoodIntel {
  const cal = nutrition.calories ?? 0;
  const protein = nutrition.protein ?? 0;
  const carbs = nutrition.carbs ?? 0;
  const sugars = nutrition.sugars ?? 0;
  const fiber = nutrition.fiber ?? 0;
  const satFat = nutrition.saturatedFat ?? 0;
  const sodium = nutrition.sodium ?? 0;

  const strengths: string[] = [];
  const warnings: string[] = [];

  if (protein >= 15) strengths.push(`Riche en protéines (${protein} g / 100g)`);
  if (fiber >= 5) strengths.push(`Bonne source de fibres (${fiber} g / 100g)`);
  if ((nutrition.omega3 ?? 0) >= 0.5)
    strengths.push("Apport intéressant en Oméga-3");
  if ((nutrition.vitaminC ?? 0) >= 20)
    strengths.push("Riche en Vitamine C antioxydante");
  if ((nutrition.vitaminD ?? 0) >= 2)
    strengths.push("Contribue aux apports en Vitamine D");
  if (cal > 0 && cal <= 80 && fiber >= 2)
    strengths.push("Faible densité calorique (idéal en déficit)");

  if (sugars >= 15) warnings.push(`Teneur élevée en sucres (${sugars} g / 100g)`);
  if (satFat >= 6)
    warnings.push(`Riche en acides gras saturés (${satFat} g / 100g)`);
  if (sodium >= 500)
    warnings.push(`Riche en sodium (${sodium} mg / 100g)`);
  if (cal >= 450 && protein < 10)
    warnings.push("Forte densité calorique : attention au grammage");

  // Score régime (1 à 10)
  let score = 6.5;
  if (protein >= 15) score += 1.5;
  if (fiber >= 4) score += 1.0;
  if (cal > 0 && cal <= 120) score += 0.5;
  if (sugars >= 15) score -= 1.5;
  if (satFat >= 8) score -= 1.0;
  if (sodium >= 600) score -= 1.0;
  const dietScore = Math.max(1, Math.min(10, Math.round(score * 10) / 10));

  const glycemicIndex: EnrichedFoodIntel["glycemicIndex"] =
    carbs < 5
      ? "low"
      : sugars >= 15 && fiber < 2
        ? "high"
        : fiber >= 4
          ? "low"
          : "moderate";

  const satietyIndex: EnrichedFoodIntel["satietyIndex"] =
    protein >= 15 || (fiber >= 5 && cal < 250)
      ? "high"
      : cal > 350 && protein < 8 && fiber < 2
        ? "low"
        : "moderate";

  const isFastFoodOrBrand =
    request.foodId.startsWith("fastfood:") ||
    request.foodId.startsWith("off:");
  const novaGroup: 1 | 2 | 3 | 4 = request.foodId.startsWith("ciqual:")
    ? 1
    : isFastFoodOrBrand
      ? 4
      : 3;

  if (strengths.length === 0) {
    strengths.push("Profil nutritionnel suivi dans ton bilan journalier");
  }

  const coachTip =
    warnings.length > 0
      ? "Associe cet aliment à des légumes riches en fibres ou une source de protéines maigres pour équilibrer le repas."
      : "Très bon choix pour ton objectif : pense à bien peser ta portion pour garder un suivi précis.";

  return {
    engine: "local",
    dietScore,
    glycemicIndex,
    satietyIndex,
    novaGroup,
    summary: `Analyse locale effectuée (${dietScore}/10). Ajoute GEMINI_API_KEY dans .env.local pour l'enrichissement IA complet des 38 nutriments.`,
    strengths: strengths.slice(0, 4),
    warnings: warnings.slice(0, 4),
    allergens: [],
    coachTip,
    enrichedNutrientCount: enrichedCount,
    agentSteps,
    enrichedAt: new Date().toISOString(),
  };
}

/**
 * Agent d'Enrichissement Nutritionnel multi-étapes :
 * 1. Analyse les nutriments déjà présents & détecte les lacunes parmi les 38 nutriments.
 * 2. Interroge Open Food Facts (outil externe) si des données de base manquent ou un code-barres existe.
 * 3. Appelle Gemini (si GEMINI_API_KEY configurée) pour compléter tous les micronutriments
 *    manquants et générer la fiche d'analyse diététique complète (score, IG, satiété, NOVA, allergènes, conseil).
 * 4. Bascule proprement sur l'analyseur local si aucune clé Gemini n'est configurée.
 */
export async function runNutritionEnrichmentAgent(
  request: EnrichFoodRequest,
): Promise<EnrichFoodResponse> {
  const agentSteps: string[] = [];
  let profile = normalizeExistingNutrition(request.existingNutritionPer100g);
  const allNewlyFilled = new Set<NutrientKey>();

  const initialMissing = detectMissingNutrients(profile);
  agentSteps.push(
    `Audit initial : ${NUTRIENT_KEYS.length - initialMissing.length}/${NUTRIENT_KEYS.length} nutriments connus`,
  );

  // Étape 2 : Grounding Open Food Facts si code-barres présent ou macros manquantes
  const shouldCheckOff =
    Boolean(request.barcode) ||
    profile.calories === null ||
    (initialMissing.length > 25 && !request.foodId.startsWith("ciqual:"));

  if (shouldCheckOff) {
    try {
      const offMatch = request.barcode
        ? await fetchOpenFoodFactsByBarcode(request.barcode)
        : (await searchOpenFoodFacts(request.name, 1))[0] ?? null;

      if (offMatch) {
        const { merged, newlyFilled } = mergeOnlyMissingNutrients(
          profile,
          offMatch.nutritionPer100g,
        );
        profile = merged;
        newlyFilled.forEach((k) => allNewlyFilled.add(k));
        if (newlyFilled.length > 0) {
          agentSteps.push(
            `Outil Open Food Facts : +${newlyFilled.length} nutriment(s) vérifié(s)`,
          );
        }
      }
    } catch {
      agentSteps.push("Outil Open Food Facts : indisponible (ignoré)");
    }
  }

  // Étape 3 : Enrichissement par l'agent Gemini (complétion 38 nutriments + fiche diététique)
  const missingAfterOff = detectMissingNutrients(profile);
  const apiKey = process.env.GEMINI_API_KEY?.trim();

  if (apiKey) {
    try {
      const prompt = `Tu es un agent diététicien-nutritionniste expert (référentiels ANSES Ciqual, USDA et tables officielles fast-food France).
Analyse cet aliment/plat :
- Nom : "${request.name}"
- Marque / Enseigne : "${request.brand ?? "Non précisée"}"
- Catégorie : "${request.category ?? "Non précisée"}"
- Portion consommée : ${request.quantityGrams} ${request.baseUnit}
- Données déjà connues pour 100${request.baseUnit} : ${JSON.stringify(profile)}

Ta mission :
1. Estime de façon réaliste les valeurs pour 100${request.baseUnit} UNIQUEMENT pour les nutriments manquants suivants : ${JSON.stringify(missingAfterOff)}.
   Respecte scrupuleusement les unités :
   - calories en kcal
   - protein, carbs, sugars, starch, fiber, fat, saturatedFat, monounsaturatedFat, polyunsaturatedFat, omega3, omega6, transFat, alcohol en g
   - cholesterol, sodium, potassium, calcium, magnesium, iron, zinc, phosphorus, copper, manganese, vitaminB1, vitaminB2, vitaminB3, vitaminB5, vitaminB6, vitaminC, vitaminE en mg
   - selenium, iodine, vitaminA, vitaminB9, vitaminB12, vitaminD, vitaminK en µg
2. Génère une analyse diététique concise en français pour un suivi de régime.

Réponds UNIQUEMENT en JSON valide :
{
  "missingNutrientsPer100g": { ...clé: nombre >= 0... },
  "dietScore": nombre entre 1 et 10,
  "glycemicIndex": "low" | "moderate" | "high" | "unknown",
  "satietyIndex": "low" | "moderate" | "high",
  "novaGroup": 1 | 2 | 3 | 4,
  "summary": "Résumé clair en 1 phrase",
  "strengths": ["Point fort 1", "Point fort 2"],
  "warnings": ["Point de vigilance 1"],
  "allergens": ["Gluten", "Lait"],
  "coachTip": "1 conseil pratique et actionnable"
}`;

      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              responseMimeType: "application/json",
              temperature: 0.2,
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
          const parsed = geminiEnrichmentSchema.safeParse(JSON.parse(rawText));
          if (parsed.success) {
            const { merged, newlyFilled } = mergeOnlyMissingNutrients(
              profile,
              parsed.data.missingNutrientsPer100g,
            );
            profile = merged;
            newlyFilled.forEach((k) => allNewlyFilled.add(k));
            agentSteps.push(
              `Agent Gemini 2.5 Flash : +${newlyFilled.length} micronutriment(s) complété(s)`,
            );

            return {
              foodId: request.foodId,
              mergedNutritionPer100g: profile,
              newlyFilledNutrients: Array.from(allNewlyFilled),
              intel: {
                engine: "gemini",
                dietScore: Math.round(parsed.data.dietScore * 10) / 10,
                glycemicIndex: parsed.data.glycemicIndex,
                satietyIndex: parsed.data.satietyIndex,
                novaGroup: parsed.data.novaGroup,
                summary: parsed.data.summary,
                strengths: parsed.data.strengths,
                warnings: parsed.data.warnings,
                allergens: parsed.data.allergens,
                coachTip: parsed.data.coachTip,
                enrichedNutrientCount: allNewlyFilled.size,
                agentSteps,
                enrichedAt: new Date().toISOString(),
              },
            };
          }
        }
      }
      agentSteps.push("Agent Gemini : réponse non exploitable -> bascule locale");
    } catch {
      agentSteps.push("Agent Gemini : délai dépassé -> bascule locale");
    }
  } else {
    agentSteps.push("Analyseur local actif (ajoute GEMINI_API_KEY pour l'IA complète)");
  }

  return {
    foodId: request.foodId,
    mergedNutritionPer100g: profile,
    newlyFilledNutrients: Array.from(allNewlyFilled),
    intel: buildLocalRuleBasedIntel(
      request,
      profile,
      allNewlyFilled.size,
      agentSteps,
    ),
  };
}
