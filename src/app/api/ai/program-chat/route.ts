import { NextResponse } from "next/server";
import { z } from "zod";
import { RECIPES_CATALOG } from "@/modules/recipes/catalog";

const mealTypeSchema = z.enum(["breakfast", "lunch", "dinner", "snack"]);

const requestSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1).max(1500),
      }),
    )
    .min(1)
    .max(20),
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
    targetCalories: z.number().min(1000).max(6000).optional(),
    targetProteinG: z.number().min(30).max(400).optional(),
    targetCarbsG: z.number().min(0).max(800).optional(),
    targetFatG: z.number().min(15).max(300).optional(),
    targetFiberG: z.number().min(10).max(120).optional(),
    targetWaterMl: z.number().min(1000).max(6000).optional(),
  }),
});

const replaceMealActionSchema = z.object({
  type: z.literal("replace_meal"),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  mealType: mealTypeSchema,
  recipeId: z.string().min(1),
  scaleFactor: z.number().min(0.4).max(2).default(1),
});

const addRecipeActionSchema = z.object({
  type: z.literal("add_recipe_to_plan"),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  mealType: mealTypeSchema,
  recipeId: z.string().min(1),
  scaleFactor: z.number().min(0.4).max(2).default(1),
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
            scaleFactor: z.number().min(0.4).max(2).default(1),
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

const aiResponseSchema = z.object({
  reply: z.string().min(1),
  actions: z.array(actionSchema).max(12).default([]),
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

/**
 * Fallback local si Gemini est indisponible : comprend les commandes courantes
 * (calories, protéines, eau, mode déficit/maintien/surplus, vider aujourd'hui).
 */
function runLocalFallback(
  lastUserText: string,
  todayIso: string,
  goals: z.infer<typeof requestSchema>["goals"],
): { reply: string; actions: ProgramCoachAction[] } {
  const text = lastUserText
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  const patch: z.infer<typeof updateGoalsActionSchema>["patch"] = {};
  const actions: ProgramCoachAction[] = [];
  const changes: string[] = [];

  const kcalMatch = text.match(/(\d{3,4})\s*(kcal|cal)/);
  if (kcalMatch) {
    const val = Math.max(1100, Math.min(5500, Number(kcalMatch[1])));
    patch.targetCalories = val;
    changes.push(`${val} kcal/j`);
  }

  const protMatch = text.match(/(\d{2,3})\s*g?\s*(de\s*)?(prot|proteine)/);
  if (protMatch) {
    const val = Math.max(40, Math.min(350, Number(protMatch[1])));
    patch.targetProteinG = val;
    changes.push(`${val} g de protéines`);
  }

  const waterLMatch = text.match(/(\d(?:[.,]\d)?)\s*(l|litre)/);
  if (waterLMatch) {
    const ml = Math.round(
      Math.max(1, Math.min(6, Number(waterLMatch[1]!.replace(",", ".")))) *
        1000,
    );
    patch.targetWaterMl = ml;
    changes.push(`${(ml / 1000).toFixed(1)} L d'eau`);
  }

  if (text.includes("prise de masse") || text.includes("surplus")) {
    patch.mode = "surplus";
    if (!patch.targetCalories && goals.mode !== "surplus") {
      patch.targetCalories = Math.min(4500, goals.targetCalories + 300);
    }
    changes.push("mode Prise de masse");
  } else if (
    text.includes("seche") ||
    text.includes("regime") ||
    text.includes("deficit") ||
    text.includes("perdre")
  ) {
    patch.mode = "deficit";
    if (!patch.targetCalories && goals.mode !== "deficit") {
      patch.targetCalories = Math.max(1300, goals.targetCalories - 250);
    }
    changes.push("mode Déficit calorique");
  } else if (text.includes("maintien")) {
    patch.mode = "maintenance";
    changes.push("mode Maintien");
  }

  if (Object.keys(patch).length > 0) {
    actions.push({ type: "update_goals", patch });
  }

  if (
    (text.includes("vide") || text.includes("supprime") || text.includes("efface")) &&
    (text.includes("aujourd") || text.includes("plan"))
  ) {
    actions.push({ type: "clear_day", date: todayIso });
    changes.push("plan d'aujourd'hui vidé");
  }

  if (actions.length > 0) {
    return {
      reply: `C'est appliqué directement sur ton programme : ${changes.join(", ")}. Dis-moi si tu veux ajuster autre chose !`,
      actions,
    };
  }

  return {
    reply:
      "Je peux modifier ton programme directement ! Essaie par exemple : « Passe mon objectif à 1900 kcal et 150g de protéines », « Passe en prise de masse », ou « Remplace mon dîner d'aujourd'hui par un plat plus léger ».",
    actions: [],
  };
}

/**
 * Coach Programme IA conversationnel capable d'exécuter directement des modifications
 * sur les objectifs journaliers et le plan de la semaine de l'utilisateur.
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

  const lastUserMsg =
    [...messages].reverse().find((m) => m.role === "user")?.content ?? "";

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const validRecipeIds = new Set(RECIPES_CATALOG.map((r) => r.id));

  if (apiKey) {
    const compactCatalog = RECIPES_CATALOG.map((r) => ({
      id: r.id,
      name: r.name,
      mealType: r.mealType,
      kcal: r.totalNutrition.calories,
      p: r.totalNutrition.protein,
      tags: r.tags,
    }));

    const systemPrompt = `Tu es le Coach Programme IA intégré d'EatScanAI.
Tu peux discuter naturellement en français avec l'utilisateur ET modifier directement son programme (objectifs journaliers et plan de la semaine) en renvoyant des actions structurées qui seront exécutées immédiatement dans l'application.

Contexte actuel :
- Aujourd'hui : ${todayIso}
- Jours de la semaine affichée : ${JSON.stringify(weekDates)}
- Objectifs actuels : ${JSON.stringify(goals)}
- Préférences alimentaires : ${dietaryPreferences.join(", ")}
- Plan actuel de la semaine : ${JSON.stringify(plannedSummary)}
- Catalogue de recettes disponibles (utilise UNIQUEMENT ces recipeId) : ${JSON.stringify(compactCatalog)}

Règles importantes :
1. Si l'utilisateur demande de modifier ses calories, macros, eau ou mode (deficit / maintenance / surplus), renvoie une action "update_goals" avec des valeurs cohérentes (si tu changes les calories ou le mode, adapte aussi les macros proportionnellement si pertinent).
2. Si l'utilisateur demande de remplacer ou ajouter un repas précis (ex: "dîner d'aujourd'hui", "déjeuner de demain"), utilise "replace_meal" ou "add_recipe_to_plan" avec un recipeId du catalogue ci-dessus et un scaleFactor adapté (0.6 à 1.5).
3. Si l'utilisateur demande de refaire toute sa semaine (ex: "passe ma semaine en végétarien", "sans poisson", "plus protéiné"), utilise "regenerate_week" sur les jours de weekDates.
4. Si l'utilisateur pose juste une question sans demander de changement, renvoie "actions": [].
5. Réponds UNIQUEMENT en JSON valide (sans markdown) :
{
  "reply": "Réponse claire, chaleureuse et concise en français expliquant exactement ce que tu viens de modifier",
  "actions": [
    { "type": "update_goals", "patch": { "targetCalories": 1900, "targetProteinG": 150 } },
    { "type": "replace_meal", "date": "${todayIso}", "mealType": "dinner", "recipeId": "...", "scaleFactor": 1.0 }
  ]
}`;

    const historyText = messages
      .map((m) => `${m.role === "user" ? "Utilisateur" : "Coach IA"} : ${m.content}`)
      .join("\n");

    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  {
                    text: `${systemPrompt}\n\nHistorique de la conversation :\n${historyText}`,
                  },
                ],
              },
            ],
            generationConfig: {
              responseMimeType: "application/json",
              temperature: 0.3,
            },
          }),
          signal: AbortSignal.timeout(20000),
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
          const validated = aiResponseSchema.safeParse(extractJson(rawText));
          if (validated.success) {
            // Filtre les actions contenant un recipeId invalide
            const safeActions = validated.data.actions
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
                      meals: d.meals.filter((m) =>
                        validRecipeIds.has(m.recipeId),
                      ),
                    }))
                    .filter((d) => d.meals.length > 0);
                  return cleanDays.length > 0
                    ? { ...action, days: cleanDays }
                    : null;
                }
                return action;
              })
              .filter((a): a is ProgramCoachAction => a !== null);

            return NextResponse.json({
              engine: "gemini",
              reply: validated.data.reply,
              actions: safeActions,
            });
          }
        }
      }
    } catch {
      // Bascule sur le fallback local ci-dessous
    }
  }

  const local = runLocalFallback(lastUserMsg, todayIso, goals);
  return NextResponse.json({
    engine: "local",
    ...local,
  });
}
