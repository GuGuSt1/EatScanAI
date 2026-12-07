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

const ALCOHOL_KEYWORDS = [
  "vodka",
  "poliakov",
  "absolut",
  "smirnoff",
  "grey goose",
  "belvedere",
  "eristoff",
  "whisky",
  "whiskey",
  "bourbon",
  "jack daniel",
  "rhum",
  "bacardi",
  "havana club",
  "captain morgan",
  "gin",
  "tequila",
  "cognac",
  "armagnac",
  "calvados",
  "pastis",
  "ricard",
  "pernod",
  "biere",
  "champagne",
  "prosecco",
  "cremant",
  "aperol",
  "spritz",
  "liqueur",
  "alcool",
  "spiritueux",
  "cidre",
  "cocktail",
  "mojito",
  "jagermeister",
  "baileys",
  "malibu",
  "martini",
  "porto",
  "get 27",
  "desperados",
  "heineken",
  "kronenbourg",
  "1664",
  "leffe",
  "chouffe",
  "vin rouge",
  "vin blanc",
  "vin rose",
];

function normalizeForMatch(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function isAlcoholicProduct(
  request: EnrichFoodRequest,
  nutrition: FoodNutritionPer100g,
): boolean {
  if ((nutrition.alcohol ?? 0) >= 0.5) return true;

  const haystack = normalizeForMatch(
    `${request.name} ${request.brand ?? ""} ${request.category ?? ""}`,
  );
  if (ALCOHOL_KEYWORDS.some((kw) => haystack.includes(kw))) {
    return true;
  }

  // Détection mathématique : calories notables (> 45 kcal) avec ~0g protéines, ~0g glucides et ~0g lipides = alcool pur/spiritueux
  const cal = nutrition.calories ?? 0;
  const macroEnergy =
    (nutrition.protein ?? 0) * 4 +
    (nutrition.carbs ?? 0) * 4 +
    (nutrition.fat ?? 0) * 9;
  if (cal >= 45 && macroEnergy <= cal * 0.25) {
    return true;
  }

  return false;
}

const tolerantGeminiSchema = z.object({
  missingNutrientsPer100g: z.record(z.string(), z.unknown()).optional(),
  dietScore: z.coerce.number().optional(),
  glycemicIndex: z.string().optional(),
  satietyIndex: z.string().optional(),
  novaGroup: z.coerce.number().optional(),
  summary: z.string().optional(),
  strengths: z.array(z.unknown()).optional(),
  warnings: z.array(z.unknown()).optional(),
  allergens: z.array(z.unknown()).optional(),
  coachTip: z.string().optional(),
});

function extractJsonObject(rawText: string): unknown {
  const trimmed = rawText.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1]!.trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start !== -1 && end > start) {
      return JSON.parse(candidate.slice(start, end + 1));
    }
    throw new Error("Invalid JSON");
  }
}

function sanitizeStringList(list: unknown[] | undefined, max: number): string[] {
  if (!Array.isArray(list)) return [];
  return list
    .map((item) => (typeof item === "string" ? item.trim() : ""))
    .filter((s) => s.length > 0)
    .slice(0, max);
}

function sanitizeNumericMap(
  record: Record<string, unknown> | undefined,
): Partial<Record<string, number | null>> {
  const out: Partial<Record<string, number | null>> = {};
  if (!record || typeof record !== "object") return out;
  for (const [key, val] of Object.entries(record)) {
    if (typeof val === "number" && Number.isFinite(val) && val >= 0) {
      out[key] = val;
    } else if (typeof val === "string") {
      const parsed = Number.parseFloat(val.replace(",", "."));
      if (Number.isFinite(parsed) && parsed >= 0) {
        out[key] = parsed;
      }
    }
  }
  return out;
}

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
 * Analyseur nutritionnel déterministe (fallback instantané lorsque l'IA est indisponible).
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

  // Cas spécifique : boisson alcoolisée / spiritueux (ex. Vodka Poliakov, rhum, bière...)
  if (isAlcoholicProduct(request, nutrition)) {
    const isHardLiquor = cal >= 150 && carbs < 5;
    const dietScore = isHardLiquor ? 1 : 2;
    return {
      engine: "local",
      dietScore,
      glycemicIndex: carbs >= 10 ? "high" : "unknown",
      satietyIndex: "low",
      novaGroup: 4,
      summary: isHardLiquor
        ? "Spiritueux / alcool fort : calories vides (7 kcal/g d'alcool) sans aucun apport nutritionnel utile."
        : "Boisson alcoolisée : apport énergétique peu rassasiant à limiter dans le cadre de tes objectifs.",
      strengths: [],
      warnings: [
        "Calories vides issues de l'alcool : freine l'oxydation des graisses et la récupération musculaire",
        "Aucun apport significatif en protéines, fibres ou micronutriments essentiels",
      ],
      allergens: [],
      coachTip:
        "À limiter au maximum : bois un grand verre d'eau entre chaque verre et évite d'en consommer à jeun.",
      enrichedNutrientCount: enrichedCount,
      agentSteps,
      enrichedAt: new Date().toISOString(),
    };
  }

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

  const summary =
    dietScore >= 7.5
      ? `Excellent profil nutritionnel (${dietScore}/10) : bien adapté à ton suivi quotidien.`
      : dietScore >= 5.5
        ? `Profil équilibré (${dietScore}/10) à intégrer en surveillant la portion.`
        : `Profil à consommer avec modération (${dietScore}/10) selon ton objectif calorique.`;

  const coachTip =
    warnings.length > 0
      ? "Associe cet aliment à des légumes riches en fibres ou une source de protéines maigres pour équilibrer le repas."
      : dietScore >= 7.5
        ? "Très bon choix pour ton objectif : pense à bien peser ta portion pour garder un suivi précis."
        : "À intégrer de façon mesurée dans ta journée en complétant avec des aliments riches en micronutriments.";

  return {
    engine: "local",
    dietScore,
    glycemicIndex,
    satietyIndex,
    novaGroup,
    summary,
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
 * 4. Bascule proprement sur l'analyseur local si l'API est indisponible.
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
            `Open Food Facts : +${newlyFilled.length} nutriment(s) vérifié(s)`,
          );
        }
      }
    } catch {
      // Ignoré silencieusement
    }
  }

  // Si produit alcoolisé détecté et champ alcohol absent, on l'estime proprement
  if (isAlcoholicProduct(request, profile) && profile.alcohol === null) {
    const cal = profile.calories ?? 0;
    const macroEnergy =
      (profile.protein ?? 0) * 4 +
      (profile.carbs ?? 0) * 4 +
      (profile.fat ?? 0) * 9;
    const estAlcohol = Math.max(0, Math.round(((cal - macroEnergy) / 7) * 10) / 10);
    if (estAlcohol > 0) {
      profile = { ...profile, alcohol: estAlcohol };
      allNewlyFilled.add("alcohol");
    }
  }

  // Étape 3 : Enrichissement par l'agent Gemini (complétion 38 nutriments + fiche diététique)
  const missingAfterOff = detectMissingNutrients(profile);
  const apiKey = process.env.GEMINI_API_KEY?.trim();

  if (apiKey) {
    try {
      const prompt = `Tu es un agent diététicien-nutritionniste expert (référentiels ANSES Ciqual, USDA et tables officielles France).
Analyse cet aliment/boisson/plat :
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
2. Génère une analyse diététique honnête et concise en français (attention : un alcool fort ou soda sucré doit avoir un dietScore bas entre 1 et 2, une satiété "low" et des warnings adaptés).

Réponds UNIQUEMENT en JSON valide sans markdown :
{
  "missingNutrientsPer100g": { "cle": 0 },
  "dietScore": 7.5,
  "glycemicIndex": "low" | "moderate" | "high" | "unknown",
  "satietyIndex": "low" | "moderate" | "high",
  "novaGroup": 1 | 2 | 3 | 4,
  "summary": "Résumé clair en 1 phrase",
  "strengths": ["Point fort 1"],
  "warnings": ["Point de vigilance 1"],
  "allergens": ["Gluten"],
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
          signal: AbortSignal.timeout(18000),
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
          const parsed = tolerantGeminiSchema.safeParse(
            extractJsonObject(rawText),
          );
          if (parsed.success && parsed.data.summary && parsed.data.coachTip) {
            const cleanedMap = sanitizeNumericMap(
              parsed.data.missingNutrientsPer100g,
            );
            const { merged, newlyFilled } = mergeOnlyMissingNutrients(
              profile,
              cleanedMap,
            );
            profile = merged;
            newlyFilled.forEach((k) => allNewlyFilled.add(k));
            agentSteps.push(
              `Gemini 2.5 Flash : +${newlyFilled.length} micronutriment(s) complété(s)`,
            );

            const isAlcohol = isAlcoholicProduct(request, profile);
            const rawScore = Number.isFinite(parsed.data.dietScore)
              ? Number(parsed.data.dietScore)
              : 6;
            const cappedScore = isAlcohol ? Math.min(2, rawScore) : rawScore;
            const dietScore = Math.max(
              1,
              Math.min(10, Math.round(cappedScore * 10) / 10),
            );

            const rawGi = (parsed.data.glycemicIndex ?? "unknown").toLowerCase();
            const glycemicIndex: EnrichedFoodIntel["glycemicIndex"] =
              rawGi === "low" ||
              rawGi === "moderate" ||
              rawGi === "high" ||
              rawGi === "unknown"
                ? rawGi
                : "unknown";

            const rawSat = (parsed.data.satietyIndex ?? "moderate").toLowerCase();
            const satietyIndex: EnrichedFoodIntel["satietyIndex"] = isAlcohol
              ? "low"
              : rawSat === "low" || rawSat === "moderate" || rawSat === "high"
                ? rawSat
                : "moderate";

            const rawNova = Math.round(parsed.data.novaGroup ?? 3);
            const novaGroup: 1 | 2 | 3 | 4 =
              rawNova <= 1 ? 1 : rawNova === 2 ? 2 : rawNova === 3 ? 3 : 4;

            return {
              foodId: request.foodId,
              mergedNutritionPer100g: profile,
              newlyFilledNutrients: Array.from(allNewlyFilled),
              intel: {
                engine: "gemini",
                dietScore,
                glycemicIndex,
                satietyIndex,
                novaGroup,
                summary: parsed.data.summary.trim(),
                strengths: isAlcohol
                  ? []
                  : sanitizeStringList(parsed.data.strengths, 4),
                warnings: sanitizeStringList(parsed.data.warnings, 4),
                allergens: sanitizeStringList(parsed.data.allergens, 6),
                coachTip: parsed.data.coachTip.trim(),
                enrichedNutrientCount: allNewlyFilled.size,
                agentSteps,
                enrichedAt: new Date().toISOString(),
              },
            };
          }
        }
      }
      agentSteps.push("Analyse locale de secours appliquée");
    } catch {
      agentSteps.push("Analyse locale de secours appliquée");
    }
  } else {
    agentSteps.push("Analyse nutritionnelle locale");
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
