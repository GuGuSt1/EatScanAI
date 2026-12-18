import { NextResponse } from "next/server";
import { z } from "zod";
import { callAiModel } from "@/lib/ai-client";
import { guardApiRequest, readJsonBodyWithLimit } from "@/lib/security";
import { RECIPES_CATALOG } from "@/modules/recipes/catalog";

const mealTypeSchema = z.enum(["breakfast", "lunch", "dinner", "snack"]);

const diaryMacroSummarySchema = z.object({
  calories: z.number(),
  protein: z.number(),
  carbs: z.number(),
  fat: z.number(),
  fiber: z.number(),
  waterMl: z.number(),
});

const todayDiarySchema = z.object({
  consumed: diaryMacroSummarySchema,
  remaining: diaryMacroSummarySchema,
  meals: z
    .array(
      z.object({
        mealType: mealTypeSchema,
        items: z
          .array(
            z.object({
              name: z.string(),
              quantityGrams: z.number(),
              baseUnit: z.enum(["g", "ml"]).default("g"),
              calories: z.number(),
              protein: z.number(),
              carbs: z.number(),
              fat: z.number(),
            }),
          )
          .max(30),
      }),
    )
    .max(4)
    .default([]),
});

const requestSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1).max(2000),
      }),
    )
    .min(1)
    .max(24),
  todayIso: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  weekDates: z
    .array(
      z.object({
        iso: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        label: z.string(),
      }),
    )
    .max(7)
    .default([]),
  goals: z.object({
    mode: z.enum(["deficit", "maintenance", "surplus"]),
    targetCalories: z.number(),
    targetProteinG: z.number(),
    targetCarbsG: z.number(),
    targetFatG: z.number(),
    targetFiberG: z.number(),
    targetWaterMl: z.number(),
  }),
  todayDiary: todayDiarySchema.optional(),
  plannedSummary: z
    .array(
      z.object({
        date: z.string(),
        mealType: mealTypeSchema,
        items: z.array(z.string()),
      }),
    )
    .max(40)
    .default([]),
  dietaryPreferences: z.array(z.string()).default(["omnivore"]),
});

const updateGoalsActionSchema = z.object({
  type: z.literal("update_goals"),
  patch: z.object({
    mode: z.enum(["deficit", "maintenance", "surplus"]).optional(),
    targetCalories: z.coerce.number().min(1000).max(7000).optional(),
    targetProteinG: z.coerce.number().min(30).max(400).optional(),
    targetCarbsG: z.coerce.number().min(0).max(1000).optional(),
    targetFatG: z.coerce.number().min(15).max(300).optional(),
    targetFiberG: z.coerce.number().min(10).max(120).optional(),
    targetWaterMl: z.coerce.number().min(1000).max(6000).optional(),
  }),
});

const replaceMealActionSchema = z.object({
  type: z.literal("replace_meal"),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  mealType: mealTypeSchema,
  recipeId: z.string().min(1),
  scaleFactor: z.coerce.number().min(0.4).max(2.5).default(1),
});

const addRecipeActionSchema = z.object({
  type: z.literal("add_recipe_to_plan"),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  mealType: mealTypeSchema,
  recipeId: z.string().min(1),
  scaleFactor: z.coerce.number().min(0.4).max(2.5).default(1),
});

const clearMealActionSchema = z.object({
  type: z.literal("clear_meal"),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  mealType: mealTypeSchema,
});

const clearDayActionSchema = z.object({
  type: z.literal("clear_day"),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

const regenerateWeekActionSchema = z.object({
  type: z.literal("regenerate_week"),
  days: z
    .array(
      z.object({
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        meals: z.array(
          z.object({
            mealType: mealTypeSchema,
            recipeId: z.string().min(1),
            scaleFactor: z.coerce.number().min(0.4).max(2.5).default(1),
          }),
        ),
      }),
    )
    .min(1)
    .max(7),
});

const actionSchema = z.discriminatedUnion("type", [
  updateGoalsActionSchema,
  replaceMealActionSchema,
  addRecipeActionSchema,
  clearMealActionSchema,
  clearDayActionSchema,
  regenerateWeekActionSchema,
]);

export type ProgramCoachAction = z.infer<typeof actionSchema>;

export interface ProgramCoachProposal {
  summary: string;
  actions: ProgramCoachAction[];
}

const recipeSuggestionSchema = z.object({
  title: z.string().min(1).max(120),
  mealType: mealTypeSchema,
  prepMinutes: z.coerce.number().min(1).max(120).optional().default(10),
  calories: z.coerce.number().min(0).max(5000),
  protein: z.coerce.number().min(0).max(400),
  carbs: z.coerce.number().min(0).max(600),
  fat: z.coerce.number().min(0).max(300),
  ingredients: z
    .array(
      z.object({
        name: z.string().min(1),
        quantity: z.string().min(1),
      }),
    )
    .min(1)
    .max(12),
  steps: z.array(z.string().min(1)).min(1).max(6),
  catalogRecipeId: z.string().nullable().optional(),
});

export type ProgramCoachRecipeSuggestion = z.infer<typeof recipeSuggestionSchema>;

const aiResponseSchema = z.object({
  reply: z.string().min(1),
  applyImmediately: z.boolean().optional().default(false),
  suggestedReplies: z.array(z.string().min(1).max(80)).max(3).optional().default([]),
  proposal: z
    .object({
      summary: z.string().min(1),
      actions: z.array(actionSchema).min(1).max(12),
    })
    .nullable()
    .optional(),
  recipeSuggestion: recipeSuggestionSchema.nullable().optional(),
});

function extractJson(rawText: string): unknown {
  const withoutThink = rawText.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  const trimmed = withoutThink.trim();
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

function filterValidActions(
  actions: ProgramCoachAction[],
  validRecipeIds: Set<string>,
): ProgramCoachAction[] {
  return actions
    .map((action) => {
      if (
        action.type === "replace_meal" ||
        action.type === "add_recipe_to_plan"
      ) {
        return validRecipeIds.has(action.recipeId) ? action : null;
      }
      if (action.type === "regenerate_week") {
        const cleanDays = action.days
          .map((d) => ({
            date: d.date,
            meals: d.meals.filter((m) => validRecipeIds.has(m.recipeId)),
          }))
          .filter((d) => d.meals.length > 0);
        return cleanDays.length > 0 ? { ...action, days: cleanDays } : null;
      }
      return action;
    })
    .filter((a): a is ProgramCoachAction => a !== null);
}

/**
 * Agent Coach Programme IA conversationnel :
 * - Tient de vraies discussions naturelles sur la nutrition, le métabolisme, le sport et les repas.
 * - Propose des ajustements concrets (proposal) SANS modifier tout seul sans accord.
 * - N'applique les modifications que lorsque l'utilisateur confirme ("oui" ou clic sur le bouton).
 */
export async function POST(request: Request) {
  const guard = await guardApiRequest(request, {
    bucket: "ai:program-chat",
    rateLimit: { max: 25, windowMs: 60_000 },
    requireAuth: true,
    checkCsrf: true,
    requireOriginInProd: true,
  });
  if (!guard.ok) return guard.response;

  const bodyRes = await readJsonBodyWithLimit(request, 128 * 1024);
  if (!bodyRes.ok) return bodyRes.response;

  const parsed = requestSchema.safeParse(bodyRes.data);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Données de conversation invalides." },
      { status: 400 },
    );
  }

  const {
    messages,
    todayIso,
    weekDates,
    goals,
    todayDiary,
    plannedSummary,
    dietaryPreferences,
  } = parsed.data;

  const validRecipeIds = new Set(RECIPES_CATALOG.map((r) => r.id));

  const mealLabelMap: Record<z.infer<typeof mealTypeSchema>, string> = {
    breakfast: "Petit-déjeuner",
    lunch: "Déjeuner",
    dinner: "Dîner",
    snack: "Collation",
  };

  const fmtRemain = (val: number, unit: string) =>
    val < 0 ? `dépassé de ${Math.abs(val)}${unit}` : `${val}${unit}`;

  const todayDiaryBlock = todayDiary
    ? [
        `- Déjà consommé aujourd'hui : ${todayDiary.consumed.calories}kcal, P=${todayDiary.consumed.protein}g, G=${todayDiary.consumed.carbs}g, L=${todayDiary.consumed.fat}g, Fib=${todayDiary.consumed.fiber}g, Eau=${todayDiary.consumed.waterMl}ml`,
        `- Reste pour aujourd'hui : ${fmtRemain(todayDiary.remaining.calories, "kcal")}, P=${fmtRemain(todayDiary.remaining.protein, "g")}, G=${fmtRemain(todayDiary.remaining.carbs, "g")}, L=${fmtRemain(todayDiary.remaining.fat, "g")}, Fib=${fmtRemain(todayDiary.remaining.fiber, "g")}, Eau=${fmtRemain(todayDiary.remaining.waterMl, "ml")}`,
        `- Repas déjà enregistrés aujourd'hui : ${
          todayDiary.meals.length > 0
            ? todayDiary.meals
                .map(
                  (m) =>
                    `${mealLabelMap[m.mealType]}: ${m.items
                      .map(
                        (i) =>
                          `${i.name} (${i.quantityGrams}${i.baseUnit}, ${i.calories}kcal, P${i.protein}g)`,
                      )
                      .join(", ")}`,
                )
                .join(" | ")
            : "aucun repas enregistré pour l'instant"
        }`,
      ].join("\n")
    : "- Journal du jour : non transmis";

  // Format ultra-compact (4x moins de tokens -> réponse < 1 seconde)
  const compactCatalog = RECIPES_CATALOG.map(
    (r) =>
      `${r.id}|${r.name}|${r.mealType}|${r.totalNutrition.calories}kcal|P${r.totalNutrition.protein}|${r.tags.join(",")}`,
  ).join("\n");

  const systemPrompt = `Tu es un vrai coach diététicien-nutritionniste humain, bienveillant, concis et ultra-pertinent dans EatScanAI.
Tu tiens de VRAIES discussions naturelles en français : tu analyses la situation (métabolisme, sport, faim, prise de masse, sèche, repas) et tu ANTICIPES ("proshot") les questions basiques suivantes en proposant 2 ou 3 réponses rapides cliquables dans "suggestedReplies" pour que l'utilisateur n'ait presque pas à taper.
- Tu as un accès EN DIRECT à tout ce que l'utilisateur a déjà mangé et bu aujourd'hui (journal du jour + macros consommées et restantes) : appuie-toi systématiquement dessus quand il demande ce qu'il lui reste à manger, s'il a assez de protéines/eau, ou d'adapter un repas à sa journée.
- Dès que l'utilisateur demande quoi manger pour finir ses calories ou protéines (de la matinée, d'un repas, d'une collation ou de la journée entière), remplis OBLIGATOIREMENT "recipeSuggestion" avec une vraie recette complète, appétissante et réaliste dont les ingrédients et grammages tombent au plus juste sur ses calories/macros restantes (ou du créneau demandé) en respectant ses préférences alimentaires. Sinon mets "recipeSuggestion": null.

RÈGLE D'OR :
- Ne modifie JAMAIS le programme sans accord explicite !
- Quand un ajustement est utile, mets "applyImmediately": false + "proposal": { "summary": "...", "actions": [...] }, et demande naturellement s'il veut que tu l'appliques.
- Si l'utilisateur vient de confirmer (« oui / vas-y / ok / applique ») une proposition précédente, mets "applyImmediately": true avec les actions dans "proposal".
- Sinon mets "proposal": null et "applyImmediately": false.
- Fais preuve de bon sens nutritionnel (ex: "je ne prends plus de poids à 4000 kcal" => PRISE DE MASSE / surplus, jamais déficit).

Contexte :
- Aujourd'hui : ${todayIso}
- Semaine : ${weekDates.map((d) => `${d.label}=${d.iso}`).join(", ")}
- Objectifs : mode=${goals.mode}, ${goals.targetCalories}kcal, P=${goals.targetProteinG}g, G=${goals.targetCarbsG}g, L=${goals.targetFatG}g, Fib=${goals.targetFiberG}g, Eau=${goals.targetWaterMl}ml
${todayDiaryBlock}
- Préférences : ${dietaryPreferences.join(", ")}
- Plan actuel : ${plannedSummary.length ? plannedSummary.map((p) => `${p.date} ${p.mealType}: ${p.items.join(", ")}`).join(" ; ") : "vide"}
- Catalogue recettes (id|nom|repas|kcal|P|tags) :
${compactCatalog}

Actions possibles dans proposal.actions :
1. { "type": "update_goals", "patch": { "mode"?: "deficit"|"maintenance"|"surplus", "targetCalories"?: number, "targetProteinG"?: number, "targetCarbsG"?: number, "targetFatG"?: number, "targetFiberG"?: number, "targetWaterMl"?: number } }
2. { "type": "replace_meal", "date": "YYYY-MM-DD", "mealType": "breakfast"|"lunch"|"dinner"|"snack", "recipeId": "...", "scaleFactor": 1.0 }
3. { "type": "add_recipe_to_plan", "date": "YYYY-MM-DD", "mealType": "...", "recipeId": "...", "scaleFactor": 1.0 }
4. { "type": "clear_meal", "date": "YYYY-MM-DD", "mealType": "..." }
5. { "type": "clear_day", "date": "YYYY-MM-DD" }
6. { "type": "regenerate_week", "days": [{ "date": "YYYY-MM-DD", "meals": [{ "mealType": "...", "recipeId": "...", "scaleFactor": 1.0 }] }] }

Réponds UNIQUEMENT en JSON valide sans markdown :
{
  "reply": "Réponse claire et humaine en français (2 à 4 phrases max)",
  "applyImmediately": false,
  "suggestedReplies": ["Réponse rapide 1", "Réponse rapide 2"],
  "proposal": null ou { "summary": "...", "actions": [...] },
  "recipeSuggestion": null ou {
    "title": "Nom appétissant de la recette",
    "mealType": "breakfast" | "lunch" | "dinner" | "snack",
    "prepMinutes": 10,
    "calories": 520,
    "protein": 42,
    "carbs": 48,
    "fat": 16,
    "ingredients": [{ "name": "Blanc de poulet", "quantity": "150 g" }],
    "steps": ["Étape 1 concise", "Étape 2 concise"],
    "catalogRecipeId": null ou "id exact du catalogue si repris"
  }
}`;

  const aiResult = await callAiModel({
    systemPrompt,
    messages,
    jsonMode: true,
    temperature: 0.4,
    timeoutMs: 15000,
  });

  if (aiResult?.text) {
    try {
      const validated = aiResponseSchema.safeParse(extractJson(aiResult.text));
      if (validated.success) {
        let cleanProposal: ProgramCoachProposal | null = null;
        if (validated.data.proposal) {
          const validActions = filterValidActions(
            validated.data.proposal.actions,
            validRecipeIds,
          );
          if (validActions.length > 0) {
            cleanProposal = {
              summary: validated.data.proposal.summary,
              actions: validActions,
            };
          }
        }

        let cleanRecipeSuggestion: ProgramCoachRecipeSuggestion | null = null;
        if (validated.data.recipeSuggestion) {
          const rs = validated.data.recipeSuggestion;
          cleanRecipeSuggestion = {
            ...rs,
            calories: Math.round(rs.calories),
            protein: Math.round(rs.protein * 10) / 10,
            carbs: Math.round(rs.carbs * 10) / 10,
            fat: Math.round(rs.fat * 10) / 10,
            catalogRecipeId:
              rs.catalogRecipeId && validRecipeIds.has(rs.catalogRecipeId)
                ? rs.catalogRecipeId
                : null,
          };
        }

        return NextResponse.json({
          engine: aiResult.provider,
          reply: validated.data.reply,
          applyImmediately: Boolean(
            validated.data.applyImmediately && cleanProposal,
          ),
          suggestedReplies: validated.data.suggestedReplies.slice(0, 3),
          proposal: cleanProposal,
          recipeSuggestion: cleanRecipeSuggestion,
        });
      }
    } catch {
      const plainText = aiResult.text.trim();
      if (plainText.length > 0 && !plainText.startsWith("{")) {
        return NextResponse.json({
          engine: aiResult.provider,
          reply: plainText,
          applyImmediately: false,
          suggestedReplies: [],
          proposal: null,
          recipeSuggestion: null,
        });
      }
    }
  }

  return NextResponse.json(
    {
      error:
        "Le Coach IA n'a pas pu joindre le modèle en ligne pour le moment. Vérifie ta clé API dans .env.local et réessaie.",
    },
    { status: 503 },
  );
}
