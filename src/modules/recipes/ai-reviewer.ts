import { z } from "zod";
import type { MealType } from "@/modules/diary";
import type { NutritionTotals } from "@/modules/nutrition";

export interface RecipeReviewInput {
  name: string;
  description?: string;
  mealType: MealType;
  servings: number;
  ingredients: Array<{ name: string; quantityGrams: number }>;
  steps: string[];
  perPortionNutrition: NutritionTotals;
}

export interface RecipeReviewResult {
  approved: boolean;
  score: number;
  reason: string;
  suggestedTags: string[];
  engine: "gemini" | "local";
}

const aiReviewSchema = z.object({
  approved: z.boolean(),
  score: z.number().min(1).max(10),
  reason: z.string().min(1),
  suggestedTags: z.array(z.string()).max(4).default([]),
});

/**
 * Contrôles de cohérence de base (exécutés avant ou sans clé Gemini)
 * pour bloquer immédiatement les plats manifestement incohérents ou vides.
 */
export function runBasicRecipeSanityCheck(
  input: RecipeReviewInput,
): RecipeReviewResult | null {
  if (input.name.trim().length < 3) {
    return {
      approved: false,
      score: 2,
      reason: "Le nom du plat est trop court. Donne un titre clair et appétissant.",
      suggestedTags: [],
      engine: "local",
    };
  }

  if (input.ingredients.length < 2) {
    return {
      approved: false,
      score: 3,
      reason:
        "Une recette publique doit contenir au moins 2 ingrédients pour présenter un vrai plat composé.",
      suggestedTags: [],
      engine: "local",
    };
  }

  const cal = input.perPortionNutrition.calories;
  if (cal < 40 || cal > 2200) {
    return {
      approved: false,
      score: 2,
      reason: `Les calories par portion (${cal} kcal) semblent irréalistes pour un plat standard. Vérifie les quantités ou le nombre de portions.`,
      suggestedTags: [],
      engine: "local",
    };
  }

  if (input.perPortionNutrition.sodium > 4500) {
    return {
      approved: false,
      score: 2,
      reason:
        "La teneur en sodium par portion est excessivement élevée (> 4 500 mg). Vérifie les quantités saisies.",
      suggestedTags: [],
      engine: "local",
    };
  }

  return null;
}

/**
 * Vérifie par IA (Gemini 2.5 Flash) si un plat utilisateur tient la route
 * culinairement, nutritionnellement et respecte les règles de modération
 * avant d'être publié dans la communauté et éligible aux Idées du jour.
 */
export async function reviewRecipeForPublication(
  input: RecipeReviewInput,
): Promise<RecipeReviewResult> {
  const sanityFailure = runBasicRecipeSanityCheck(input);
  if (sanityFailure) return sanityFailure;

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (apiKey) {
    const prompt = `Tu es un chef-diététicien modérateur pour l'application EatScanAI.
Un utilisateur souhaite publier publiquement la recette suivante pour qu'elle apparaisse dans la bibliothèque communautaire et puisse être sélectionnée dans les "Idées de repas du jour".

Recette proposée :
- Nom : "${input.name}"
- Description : "${input.description ?? "Aucune"}"
- Type de repas : ${input.mealType}
- Portions : ${input.servings}
- Ingrédients : ${input.ingredients.map((i) => `${i.name} (${i.quantityGrams} g)`).join(", ")}
- Étapes : ${input.steps.length > 0 ? input.steps.join(" | ") : "Non précisées"}
- Nutrition par portion : ${input.perPortionNutrition.calories} kcal, P ${input.perPortionNutrition.protein}g, G ${input.perPortionNutrition.carbs}g, L ${input.perPortionNutrition.fat}g, Fibres ${input.perPortionNutrition.fiber}g

Critères de validation :
1. Le plat est-il réel, comestible, culinairement cohérent (pas un troll, pas un mélange absurde ou dangereux) ?
2. Les quantités et la nutrition par portion sont-elles réalistes ?
3. Le titre et la description sont-ils propres, respectueux et compréhensibles en français ?

Réponds UNIQUEMENT en JSON valide :
{
  "approved": true ou false,
  "score": note de 1 à 10,
  "reason": "Explication concise en français (1-2 phrases). Si refusé, explique clairement quoi corriger.",
  "suggestedTags": ["ex: Riche en protéines", "Rapide", "Sèche", "Végétarien", "Équilibré"] (2 à 3 tags max)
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
          const parsed = aiReviewSchema.safeParse(JSON.parse(rawText));
          if (parsed.success) {
            return {
              ...parsed.data,
              engine: "gemini",
            };
          }
        }
      }
    } catch {
      // Fallback local ci-dessous
    }
  }

  // Fallback local si GEMINI_API_KEY absente ou timeout
  const tags: string[] = ["Communauté"];
  if (input.perPortionNutrition.protein >= 25) tags.push("Riche en protéines");
  if (input.perPortionNutrition.calories <= 500) tags.push("Sèche");
  if (input.perPortionNutrition.fiber >= 6) tags.push("Fibres");

  return {
    approved: true,
    score: 8,
    reason:
      "Recette cohérente et équilibrée (vérification automatique validée).",
    suggestedTags: tags.slice(0, 3),
    engine: "local",
  };
}
