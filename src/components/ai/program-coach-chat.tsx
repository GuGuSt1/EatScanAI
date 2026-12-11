"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import {
  Bot,
  Check,
  CheckCircle2,
  ChefHat,
  Clock,
  Loader2,
  Plus,
  RotateCcw,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import type {
  ProgramCoachAction,
  ProgramCoachProposal,
  ProgramCoachRecipeSuggestion,
} from "@/app/api/ai/program-chat/route";
import {
  formatLocalDateIso,
  useDiary,
  type MealType,
} from "@/modules/diary";
import type { FoodItem } from "@/modules/foods";
import { emptyFoodNutrition } from "@/modules/nutrition";
import { useOnboardingProfile } from "@/modules/onboarding/use-onboarding-profile";
import {
  getWeekDays,
  getWeekStartMonday,
  useWeeklyPlan,
} from "@/modules/planner";
import {
  RECIPES_CATALOG,
  buildSavedRecipe,
  recipeToFoodItem,
} from "@/modules/recipes";
import { cn } from "@/lib/utils";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  appliedLabels?: string[];
  suggestedReplies?: string[];
  proposal?: ProgramCoachProposal | null;
  proposalStatus?: "pending" | "accepted" | "declined";
  recipeSuggestion?: ProgramCoachRecipeSuggestion | null;
  recipeAdded?: boolean;
}

const QUICK_PROMPTS = [
  "Donne-moi une recette pour finir mes calories d'aujourd'hui",
  "Aide-moi à trouver quoi manger pour finir ma matinée",
  "Est-ce que j'ai assez de protéines aujourd'hui ?",
  "J'ai souvent faim le soir, comment ajuster mon programme ?",
];

const MEAL_LABEL_MAP: Record<MealType, string> = {
  breakfast: "Petit-déjeuner",
  lunch: "Déjeuner",
  dinner: "Dîner",
  snack: "Collation",
};

const MODE_LABEL_MAP = {
  deficit: "Déficit",
  maintenance: "Maintien",
  surplus: "Prise de masse",
} as const;

const YES_REGEX =
  /^(oui|ouais|ok|okay|d'?accord|vas-y|vasy|go|applique|appliquer|yes|je veux bien|parfait|c'?est bon|fais-le|fais le|valide|valider)[.!?\s]*$/i;
const NO_REGEX =
  /^(non|nan|nope|pas besoin|annule|annuler|laisse tomber|non merci)[.!?\s]*$/i;

export function ProgramCoachChat() {
  const pathname = usePathname();
  const {
    todayIso,
    goals,
    updateGoals,
    getDayEntries,
    getDayTotals,
    getDayWater,
    addFoodToMeal,
  } = useDiary();
  const { profile } = useOnboardingProfile();
  const {
    items: plannedItems,
    addPlannedRecipe,
    replaceMealPlan,
    clearMealPlan,
    clearDayPlan,
    applyGeneratedWeekPlan,
  } = useWeeklyPlan();

  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      content:
        "Salut ! Je suis ton Coach Nutrition IA. On peut discuter de ton objectif, ton métabolisme, ta faim ou tes repas — et si un ajustement est utile, je te le proposerai avant de le modifier.",
    },
  ]);

  const scrollRef = useRef<HTMLDivElement | null>(null);

  const weekDays = useMemo(() => {
    const base = todayIso || "2026-12-07";
    return getWeekDays(getWeekStartMonday(base));
  }, [todayIso]);

  useEffect(() => {
    if (open && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, open, sending]);

  if (pathname === "/login" || pathname === "/onboarding") {
    return null;
  }

  function executeActions(actions: ProgramCoachAction[]): string[] {
    const applied: string[] = [];

    for (const action of actions) {
      if (action.type === "update_goals") {
        updateGoals(action.patch);
        const parts: string[] = [];
        if (action.patch.mode) parts.push(MODE_LABEL_MAP[action.patch.mode]);
        if (action.patch.targetCalories)
          parts.push(`${Math.round(action.patch.targetCalories)} kcal`);
        if (action.patch.targetProteinG)
          parts.push(`P ${Math.round(action.patch.targetProteinG)}g`);
        if (action.patch.targetCarbsG !== undefined)
          parts.push(`G ${Math.round(action.patch.targetCarbsG)}g`);
        if (action.patch.targetFatG)
          parts.push(`L ${Math.round(action.patch.targetFatG)}g`);
        if (action.patch.targetWaterMl)
          parts.push(`${(action.patch.targetWaterMl / 1000).toFixed(1)} L eau`);
        applied.push(
          `Objectifs mis à jour${parts.length ? ` (${parts.join(" • ")})` : ""}`,
        );
      } else if (action.type === "replace_meal") {
        const recipe = RECIPES_CATALOG.find((r) => r.id === action.recipeId);
        if (!recipe) continue;
        const scale = action.scaleFactor ?? 1;
        const groupId = crypto.randomUUID();
        replaceMealPlan(
          action.date,
          action.mealType,
          recipe.ingredients.map((ing) => ({
            food: ing.food,
            quantityGrams: Math.max(5, Math.round(ing.quantityGrams * scale)),
            recipeGroupId: groupId,
            recipeId: recipe.id,
            recipeName: recipe.name,
          })),
        );
        applied.push(
          `${MEAL_LABEL_MAP[action.mealType]} (${action.date.slice(5).split("-").reverse().join("/")}) → ${recipe.name}`,
        );
      } else if (action.type === "add_recipe_to_plan") {
        const recipe = RECIPES_CATALOG.find((r) => r.id === action.recipeId);
        if (!recipe) continue;
        const scale = action.scaleFactor ?? 1;
        addPlannedRecipe({
          date: action.date,
          mealType: action.mealType,
          recipeId: recipe.id,
          recipeName: recipe.name,
          ingredients: recipe.ingredients.map((ing) => ({
            food: ing.food,
            quantityGrams: Math.max(5, Math.round(ing.quantityGrams * scale)),
          })),
        });
        applied.push(
          `Ajouté au ${MEAL_LABEL_MAP[action.mealType].toLowerCase()} : ${recipe.name}`,
        );
      } else if (action.type === "clear_meal") {
        clearMealPlan(action.date, action.mealType);
        applied.push(
          `${MEAL_LABEL_MAP[action.mealType]} du ${action.date.slice(5).split("-").reverse().join("/")} vidé`,
        );
      } else if (action.type === "clear_day") {
        clearDayPlan(action.date);
        applied.push(
          `Plan du ${action.date.slice(5).split("-").reverse().join("/")} vidé`,
        );
      } else if (action.type === "regenerate_week") {
        const flatEntries: Array<{
          date: string;
          mealType: MealType;
          food: (typeof RECIPES_CATALOG)[number]["ingredients"][number]["food"];
          quantityGrams: number;
          recipeGroupId: string;
          recipeId: string;
          recipeName: string;
        }> = [];
        const dates = action.days.map((d) => d.date);
        for (const day of action.days) {
          for (const meal of day.meals) {
            const recipe = RECIPES_CATALOG.find((r) => r.id === meal.recipeId);
            if (!recipe) continue;
            const scale = meal.scaleFactor ?? 1;
            const groupId = crypto.randomUUID();
            for (const ing of recipe.ingredients) {
              flatEntries.push({
                date: day.date,
                mealType: meal.mealType,
                food: ing.food,
                quantityGrams: Math.max(
                  5,
                  Math.round(ing.quantityGrams * scale),
                ),
                recipeGroupId: groupId,
                recipeId: recipe.id,
                recipeName: recipe.name,
              });
            }
          }
        }
        if (flatEntries.length > 0) {
          applyGeneratedWeekPlan(dates, flatEntries);
          applied.push(`Plan semaine mis à jour (${dates.length} jour(s))`);
        }
      }
    }

    return applied;
  }

  function handleAcceptProposal(messageId: string, proposal: ProgramCoachProposal) {
    const appliedLabels = executeActions(proposal.actions);
    setMessages((prev) => [
      ...prev.map((m) =>
        m.id === messageId ? { ...m, proposalStatus: "accepted" as const } : m,
      ),
      {
        id: crypto.randomUUID(),
        role: "assistant",
        content: "C'est fait ! J'ai appliqué ces modifications à ton programme.",
        appliedLabels,
      },
    ]);
  }

  function handleDeclineProposal(messageId: string) {
    setMessages((prev) => [
      ...prev.map((m) =>
        m.id === messageId ? { ...m, proposalStatus: "declined" as const } : m,
      ),
      {
        id: crypto.randomUUID(),
        role: "assistant",
        content:
          "Pas de souci, je ne touche à rien ! Dis-moi si tu veux qu'on ajuste différemment.",
      },
    ]);
  }

  function handleAddRecipeSuggestionToDiary(
    messageId: string,
    recipe: ProgramCoachRecipeSuggestion,
  ) {
    const activeDate = todayIso || formatLocalDateIso();
    const catalogMatch = recipe.catalogRecipeId
      ? RECIPES_CATALOG.find((r) => r.id === recipe.catalogRecipeId)
      : undefined;

    if (catalogMatch) {
      const ratioRaw =
        catalogMatch.totalNutrition.calories > 0
          ? recipe.calories / catalogMatch.totalNutrition.calories
          : 1;
      const scale = Math.min(2.5, Math.max(0.4, ratioRaw));
      const saved = buildSavedRecipe({
        id: catalogMatch.id,
        name: catalogMatch.name,
        description: catalogMatch.description,
        imageUrl: catalogMatch.imageUrl,
        servings: 1,
        ingredients: catalogMatch.ingredients.map((ing, idx) => ({
          id: `${catalogMatch.id}-${idx}`,
          food: ing.food,
          quantityGrams: ing.quantityGrams,
        })),
      });
      const food = recipeToFoodItem(saved);
      const scaledGrams = Math.max(
        20,
        Math.round(food.defaultServingGrams * scale),
      );
      addFoodToMeal({
        date: activeDate,
        mealType: recipe.mealType,
        food,
        quantityGrams: scaledGrams,
      });
    } else {
      const customFood: FoodItem = {
        id: `coach-recipe:${crypto.randomUUID()}`,
        source: "ai_estimated",
        name: recipe.title,
        brand: "Recette Coach IA",
        category: "Recettes Coach IA",
        baseUnit: "g",
        defaultServingGrams: 100,
        defaultServingLabel: "1 portion",
        nutritionPer100g: {
          ...emptyFoodNutrition(),
          calories: Math.round(recipe.calories),
          protein: Math.round(recipe.protein * 10) / 10,
          carbs: Math.round(recipe.carbs * 10) / 10,
          fat: Math.round(recipe.fat * 10) / 10,
        },
      };
      addFoodToMeal({
        date: activeDate,
        mealType: recipe.mealType,
        food: customFood,
        quantityGrams: 100,
      });
    }

    setMessages((prev) =>
      prev.map((m) => (m.id === messageId ? { ...m, recipeAdded: true } : m)),
    );
  }

  async function sendMessage(rawText?: string) {
    const text = (rawText ?? input).trim();
    if (!text || sending) return;

    // Si une proposition est en attente et que l'utilisateur répond directement "oui" ou "non"
    const pendingMsg = [...messages]
      .reverse()
      .find((m) => m.proposal && m.proposalStatus === "pending");

    if (pendingMsg?.proposal && YES_REGEX.test(text)) {
      const userMsg: ChatMessage = {
        id: crypto.randomUUID(),
        role: "user",
        content: text,
      };
      const appliedLabels = executeActions(pendingMsg.proposal.actions);
      setInput("");
      setMessages((prev) => [
        ...prev.map((m) =>
          m.id === pendingMsg.id
            ? { ...m, proposalStatus: "accepted" as const }
            : m,
        ),
        userMsg,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          content:
            "Parfait, c'est appliqué directement sur ton programme ! Tu veux ajuster autre chose ?",
          appliedLabels,
        },
      ]);
      return;
    }

    if (pendingMsg?.proposal && NO_REGEX.test(text)) {
      const userMsg: ChatMessage = {
        id: crypto.randomUUID(),
        role: "user",
        content: text,
      };
      setInput("");
      setMessages((prev) => [
        ...prev.map((m) =>
          m.id === pendingMsg.id
            ? { ...m, proposalStatus: "declined" as const }
            : m,
        ),
        userMsg,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          content:
            "Compris, je laisse ton programme tel quel. Qu'est-ce que tu préférerais faire ?",
        },
      ]);
      return;
    }

    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: "user",
      content: text,
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput("");
    setSending(true);

    const weekSet = new Set(weekDays.map((d) => d.iso));
    const summaryMap = new Map<
      string,
      { date: string; mealType: MealType; items: string[] }
    >();
    for (const item of plannedItems) {
      if (!weekSet.has(item.date)) continue;
      const key = `${item.date}:${item.mealType}`;
      const existing = summaryMap.get(key) ?? {
        date: item.date,
        mealType: item.mealType,
        items: [],
      };
      existing.items.push(
        `${item.food.name} (${item.quantityGrams}${item.food.baseUnit})`,
      );
      summaryMap.set(key, existing);
    }

    const activeDate = todayIso || formatLocalDateIso();
    const todayEntries = getDayEntries(activeDate);
    const todayTotals = getDayTotals(activeDate);
    const todayWaterMl = getDayWater(activeDate);

    const round1 = (v: number) => Math.round(v * 10) / 10;
    const mealOrder: MealType[] = ["breakfast", "lunch", "dinner", "snack"];
    const groupedMeals = mealOrder
      .map((mealType) => {
        const items = todayEntries
          .filter((entry) => entry.mealType === mealType)
          .slice(0, 30)
          .map((entry) => ({
            name: entry.label,
            quantityGrams: Math.round(entry.quantityGrams),
            baseUnit: entry.baseUnit,
            calories: Math.round(entry.nutritionSnapshot.calories),
            protein: round1(entry.nutritionSnapshot.protein),
            carbs: round1(entry.nutritionSnapshot.carbs),
            fat: round1(entry.nutritionSnapshot.fat),
          }));
        return { mealType, items };
      })
      .filter((group) => group.items.length > 0);

    const todayDiary = {
      consumed: {
        calories: Math.round(todayTotals.calories),
        protein: round1(todayTotals.protein),
        carbs: round1(todayTotals.carbs),
        fat: round1(todayTotals.fat),
        fiber: round1(todayTotals.fiber),
        waterMl: Math.round(todayWaterMl),
      },
      remaining: {
        calories: Math.round(goals.targetCalories - todayTotals.calories),
        protein: round1(goals.targetProteinG - todayTotals.protein),
        carbs: round1(goals.targetCarbsG - todayTotals.carbs),
        fat: round1(goals.targetFatG - todayTotals.fat),
        fiber: round1(goals.targetFiberG - todayTotals.fiber),
        waterMl: Math.round(goals.targetWaterMl - todayWaterMl),
      },
      meals: groupedMeals,
    };

    try {
      const res = await fetch("/api/ai/program-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: nextHistory
            .filter((m) => m.id !== "welcome")
            .slice(-16)
            .map((m) => ({ role: m.role, content: m.content })),
          todayIso: activeDate,
          weekDates: weekDays.map((d) => ({
            iso: d.iso,
            label: `${d.shortName} ${d.dayNumber}`,
          })),
          goals,
          todayDiary,
          plannedSummary: Array.from(summaryMap.values()),
          dietaryPreferences: profile?.input.dietaryPreferences ?? ["omnivore"],
        }),
      });

      const data = (await res.json()) as {
        reply?: string;
        applyImmediately?: boolean;
        suggestedReplies?: string[];
        proposal?: ProgramCoachProposal | null;
        recipeSuggestion?: ProgramCoachRecipeSuggestion | null;
        error?: string;
      };

      if (!res.ok || !data.reply) {
        setMessages((prev) => [
          ...prev,
          {
            id: crypto.randomUUID(),
            role: "assistant",
            content:
              data.error ??
              "Désolé, je n'ai pas pu traiter ta demande. Réessaie dans un instant.",
          },
        ]);
      } else if (data.applyImmediately && data.proposal) {
        const appliedLabels = executeActions(data.proposal.actions);
        setMessages((prev) => [
          ...prev,
          {
            id: crypto.randomUUID(),
            role: "assistant",
            content: data.reply!,
            appliedLabels,
            suggestedReplies: data.suggestedReplies ?? [],
            recipeSuggestion: data.recipeSuggestion ?? null,
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: crypto.randomUUID(),
            role: "assistant",
            content: data.reply!,
            suggestedReplies: data.suggestedReplies ?? [],
            proposal: data.proposal ?? null,
            proposalStatus: data.proposal ? "pending" : undefined,
            recipeSuggestion: data.recipeSuggestion ?? null,
          },
        ]);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          content: "Erreur réseau. Vérifie ta connexion et réessaie.",
        },
      ]);
    } finally {
      setSending(false);
    }
  }

  function handleResetChat() {
    setMessages([
      {
        id: "welcome",
        role: "assistant",
        content:
          "Conversation réinitialisée ! De quoi veux-tu discuter pour ton programme ?",
      },
    ]);
  }

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] right-4 z-40 inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground shadow-lg transition-transform hover:scale-105 hover:opacity-95 md:bottom-6 md:right-6"
          aria-label="Ouvrir le Coach Programme IA"
        >
          <Sparkles className="h-4 w-4" />
          <span>Coach IA</span>
        </button>
      )}

      {open && (
        <div className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] right-4 z-50 flex h-[540px] max-h-[72vh] w-[380px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl md:bottom-6 md:right-6 md:max-h-[78vh]">
          {/* En-tête */}
          <div className="flex items-center justify-between gap-2 border-b border-border bg-primary/5 px-4 py-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary text-primary-foreground">
                <Bot className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold leading-tight text-foreground">
                  Coach Programme IA
                </h2>
                <p className="text-[11px] text-muted-foreground">
                  Discute librement • valide avant modification
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleResetChat}
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                title="Nouvelle discussion"
                aria-label="Nouvelle discussion"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                aria-label="Fermer le chat"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Fil de messages */}
          <div
            ref={scrollRef}
            className="flex-1 space-y-3 overflow-y-auto px-4 py-3.5"
          >
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={cn(
                  "flex flex-col gap-1.5",
                  msg.role === "user" ? "items-end" : "items-start",
                )}
              >
                <div
                  className={cn(
                    "max-w-[90%] whitespace-pre-line rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed",
                    msg.role === "user"
                      ? "rounded-br-sm bg-primary text-primary-foreground"
                      : "rounded-bl-sm border border-border bg-background text-foreground",
                  )}
                >
                  {msg.content}
                </div>

                {/* Carte de recette générée et calibrée sur la journée */}
                {msg.recipeSuggestion && (
                  <div className="w-[94%] space-y-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 font-bold text-foreground">
                          <ChefHat className="h-3.5 w-3.5 shrink-0 text-primary" />
                          <span className="leading-snug">
                            {msg.recipeSuggestion.title}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
                          <span className="rounded-full bg-primary/10 px-2 py-0.5 font-semibold text-primary">
                            {MEAL_LABEL_MAP[msg.recipeSuggestion.mealType]}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {msg.recipeSuggestion.prepMinutes} min
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="tabular-nums rounded-lg bg-card px-2.5 py-1.5 text-[11px] font-semibold text-foreground shadow-2xs">
                      {msg.recipeSuggestion.calories} kcal • P{" "}
                      {msg.recipeSuggestion.protein}g • G{" "}
                      {msg.recipeSuggestion.carbs}g • L{" "}
                      {msg.recipeSuggestion.fat}g
                    </div>

                    <div className="space-y-1">
                      <p className="text-[11px] font-semibold text-foreground">
                        Ingrédients :
                      </p>
                      <ul className="space-y-0.5 text-[11px] text-muted-foreground">
                        {msg.recipeSuggestion.ingredients.map((ing, idx) => (
                          <li
                            key={`${ing.name}-${idx}`}
                            className="flex items-center justify-between gap-2"
                          >
                            <span className="truncate text-foreground/90">
                              • {ing.name}
                            </span>
                            <span className="shrink-0 font-medium tabular-nums text-primary">
                              {ing.quantity}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="space-y-1">
                      <p className="text-[11px] font-semibold text-foreground">
                        Préparation :
                      </p>
                      <ol className="space-y-1 text-[11px] text-muted-foreground">
                        {msg.recipeSuggestion.steps.map((step, idx) => (
                          <li key={idx}>
                            <span className="font-semibold text-foreground">
                              {idx + 1}.{" "}
                            </span>
                            {step}
                          </li>
                        ))}
                      </ol>
                    </div>

                    {msg.recipeAdded ? (
                      <div className="flex items-center justify-center gap-1.5 rounded-lg bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Ajoutée au{" "}
                        {MEAL_LABEL_MAP[
                          msg.recipeSuggestion.mealType
                        ].toLowerCase()}
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          handleAddRecipeSuggestionToDiary(
                            msg.id,
                            msg.recipeSuggestion!,
                          )
                        }
                        className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-90"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Ajouter au{" "}
                        {MEAL_LABEL_MAP[
                          msg.recipeSuggestion.mealType
                        ].toLowerCase()}
                      </button>
                    )}
                  </div>
                )}

                {/* Carte de proposition en attente de validation */}
                {msg.proposal && msg.proposalStatus === "pending" && (
                  <div className="w-[92%] space-y-2.5 rounded-xl border border-primary/30 bg-primary/5 p-3 text-xs">
                    <div className="flex items-center gap-1.5 font-semibold text-primary">
                      <Sparkles className="h-3.5 w-3.5 shrink-0" />
                      <span>Proposition de modification</span>
                    </div>
                    <p className="text-foreground">{msg.proposal.summary}</p>
                    <div className="flex items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() =>
                          handleAcceptProposal(msg.id, msg.proposal!)
                        }
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-90"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Oui, appliquer
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeclineProposal(msg.id)}
                        className="rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        Non merci
                      </button>
                    </div>
                  </div>
                )}

                {msg.proposal && msg.proposalStatus === "declined" && (
                  <span className="text-[11px] italic text-muted-foreground">
                    Proposition refusée
                  </span>
                )}

                {msg.appliedLabels && msg.appliedLabels.length > 0 && (
                  <div className="flex max-w-[92%] flex-col gap-1">
                    {msg.appliedLabels.map((label, idx) => (
                      <span
                        key={idx}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        <span>{label}</span>
                      </span>
                    ))}
                  </div>
                )}

                {/* Réponses rapides proshot sur le dernier message du Coach */}
                {msg.role === "assistant" &&
                  msg.id === messages[messages.length - 1]?.id &&
                  !sending &&
                  msg.suggestedReplies &&
                  msg.suggestedReplies.length > 0 && (
                    <div className="flex max-w-[95%] flex-wrap gap-1.5 pt-1">
                      {msg.suggestedReplies.map((replyChip) => (
                        <button
                          key={replyChip}
                          type="button"
                          onClick={() => void sendMessage(replyChip)}
                          className="rounded-xl border border-primary/25 bg-primary/5 px-2.5 py-1 text-left text-[11px] font-medium text-primary transition-colors hover:bg-primary/15"
                        >
                          {replyChip}
                        </button>
                      ))}
                    </div>
                  )}
              </div>
            ))}

            {sending && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                <span>Le Coach IA réfléchit...</span>
              </div>
            )}

            {messages.length === 1 && !sending && (
              <div className="space-y-1.5 pt-2">
                <p className="text-[11px] font-medium text-muted-foreground">
                  Exemples pour démarrer :
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_PROMPTS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => void sendMessage(q)}
                      className="rounded-xl border border-border bg-muted/40 px-2.5 py-1.5 text-left text-[11px] text-foreground transition-colors hover:border-primary/40 hover:bg-primary/5"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Barre d'envoi */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
            className="flex items-center gap-2 border-t border-border bg-background p-2.5"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Discute avec ton Coach IA (ou réponds oui)..."
              disabled={sending}
              className="flex-1 rounded-xl border border-border bg-card px-3 py-2 text-xs outline-none placeholder:text-muted-foreground focus:border-primary disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={sending || input.trim().length === 0}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-xs hover:opacity-90 disabled:opacity-40"
              aria-label="Envoyer"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      )}
    </>
  );
}
