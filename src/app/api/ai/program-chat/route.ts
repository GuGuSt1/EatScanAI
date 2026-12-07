import { NextResponse } from "next/server";
import { z } from "zod";
import { callAiModel } from "@/lib/ai-client";
import { RECIPES_CATALOG } from "@/modules/recipes/catalog";

const mealTypeSchema = z.enum(["breakfast", "lunch", "dinner", "snack"]);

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

const aiResponseSchema = z.object({
  reply: z.string().min(1),
  applyImmediately: z.boolean().optional().default(false),
  proposal: z
    .object({
      summary: z.string().min(1),
      actions: z.array(actionSchema).min(1).max(12),
    })
    .nullable()
    .optional(),
});

function extractJson(rawText: string): unknown {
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
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON invalide." }, { status: 400 });
  }

  const parsed = requestSchema.safeParse(body);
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
    plannedSummary,
    dietaryPreferences,
  } = parsed.data;

  const validRecipeIds = new Set(RECIPES_CATALOG.map((r) => r.id));

  const compactCatalog = RECIPES_CATALOG.map((r) => ({
    id: r.id,
    name: r.name,
    mealType: r.mealType,
    kcal: r.totalNutrition.calories,
    p: r.totalNutrition.protein,
    tags: r.tags,
  }));

  const systemPrompt = `Tu es un vrai coach diététicien-nutritionniste humain, bienveillant et expert, intégré dans EatScanAI.
Tu tiens de VRAIES discussions naturelles en français avec l'utilisateur : tu écoutes sa situation, tu analyses son métabolisme/entraînement/faim/objectifs, tu poses des questions pertinentes si besoin, et tu lui proposes des ajustements réfléchis.

RÈGLE D'OR (TRÈS IMPORTANT) :
- Ne modifie JAMAIS le programme sans l'accord explicite de l'utilisateur !
- Quand tu identifies une modification utile (objectifs calories/macros/mode ou changement dans son plan de repas), mets "applyImmediately": false et renseigne "proposal": { "summary": "...", "actions": [...] }, puis demande-lui naturellement à la fin de ta réponse s'il veut que tu appliques cette modification (ex. « Tu veux que j'applique cet ajustement ? »).
- Si l'utilisateur vient de répondre clairement « oui / vas-y / ok / applique / d'accord » à une proposition que tu as faite juste avant dans la conversation, mets "applyImmediately": true avec les actions correspondantes dans "proposal".
- Si tu es simplement en train de discuter, conseiller ou poser une question avant de proposer un changement, mets "proposal": null et "applyImmediately": false.
- Fais preuve de bon sens nutritionnel ! Par exemple, si quelqu'un dit « je ne prends plus de poids à 4000 kcal », c'est un objectif de PRISE DE MASSE (surplus, ex. 4300 kcal), jamais un déficit !

Contexte actuel de l'utilisateur :
- Aujourd'hui : ${todayIso}
- Jours de la semaine : ${JSON.stringify(weekDates)}
- Objectifs actuels : ${JSON.stringify(goals)}
- Préférences alimentaires : ${dietaryPreferences.join(", ")}
- Plan actuel de la semaine : ${JSON.stringify(plannedSummary)}
- Catalogue de recettes (utilise UNIQUEMENT ces recipeId) : ${JSON.stringify(compactCatalog)}

Types d'actions autorisées dans proposal.actions :
1. { "type": "update_goals", "patch": { "mode"?: "deficit"|"maintenance"|"surplus", "targetCalories"?: number, "targetProteinG"?: number, "targetCarbsG"?: number, "targetFatG"?: number, "targetFiberG"?: number, "targetWaterMl"?: number } }
2. { "type": "replace_meal", "date": "YYYY-MM-DD", "mealType": "breakfast"|"lunch"|"dinner"|"snack", "recipeId": "...", "scaleFactor": 1.0 }
3. { "type": "add_recipe_to_plan", "date": "YYYY-MM-DD", "mealType": "...", "recipeId": "...", "scaleFactor": 1.0 }
4. { "type": "clear_meal", "date": "YYYY-MM-DD", "mealType": "..." }
5. { "type": "clear_day", "date": "YYYY-MM-DD" }
6. { "type": "regenerate_week", "days": [{ "date": "YYYY-MM-DD", "meals": [{ "mealType": "...", "recipeId": "...", "scaleFactor": 1.0 }] }] }

Réponds UNIQUEMENT en JSON valide (sans texte autour ni balises markdown) :
{
  "reply": "Ta réponse naturelle de coach en français (2 à 5 phrases claires, humaines et précises)",
  "applyImmediately": false,
  "proposal": {
    "summary": "Résumé court de ce qui sera modifié (ex: Prise de masse • 4300 kcal/j • P 170g • G 560g • L 120g)",
    "actions": [ ... ]
  }
}`;

  const aiResult = await callAiModel({
    systemPrompt,
    messages,
    jsonMode: true,
    temperature: 0.45,
    timeoutMs: 22000,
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

        return NextResponse.json({
          engine: aiResult.provider,
          reply: validated.data.reply,
          applyImmediately: Boolean(
            validated.data.applyImmediately && cleanProposal,
          ),
          proposal: cleanProposal,
        });
      }
    } catch {
      // Si le modèle a répondu en texte libre (non JSON), on renvoie directement sa vraie réponse conversationnelle !
      const plainText = aiResult.text.trim();
      if (plainText.length > 0 && !plainText.startsWith("{")) {
        return NextResponse.json({
          engine: aiResult.provider,
          reply: plainText,
          applyImmediately: false,
          proposal: null,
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
