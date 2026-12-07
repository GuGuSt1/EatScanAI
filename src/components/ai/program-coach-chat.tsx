"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import {
  Bot,
  CheckCircle2,
  Loader2,
  RotateCcw,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import type { ProgramCoachAction } from "@/app/api/ai/program-chat/route";
import { MEAL_TYPES, useDiary, type MealType } from "@/modules/diary";
import { useOnboardingProfile } from "@/modules/onboarding/use-onboarding-profile";
import {
  getWeekDays,
  getWeekStartMonday,
  useWeeklyPlan,
} from "@/modules/planner";
import { RECIPES_CATALOG } from "@/modules/recipes/catalog";
import { cn } from "@/lib/utils";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  appliedLabels?: string[];
}

const QUICK_PROMPTS = [
  "Passe mon objectif à 1900 kcal et 150g de protéines",
  "Remplace mon dîner d'aujourd'hui par un plat plus léger",
  "Passe mon programme en prise de masse",
  "Adapte ma semaine sans poisson",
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

export function ProgramCoachChat() {
  const pathname = usePathname();
  const { todayIso, goals, updateGoals } = useDiary();
  const { profile } = useOnboardingProfile();
  const {
    items: plannedItems,
    addPlannedFood,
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
        "Salut ! Je suis ton Coach IA. Dis-moi ce que tu veux changer (calories, macros, mode sèche/prise de masse, remplacer un repas ou refaire ta semaine) et je modifie ton programme directement.",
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

  // Masqué sur login et onboarding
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
        replaceMealPlan(
          action.date,
          action.mealType,
          recipe.ingredients.map((ing) => ({
            food: ing.food,
            quantityGrams: Math.max(5, Math.round(ing.quantityGrams * scale)),
          })),
        );
        applied.push(
          `${MEAL_LABEL_MAP[action.mealType]} (${action.date.slice(5).split("-").reverse().join("/")}) → ${recipe.name}`,
        );
      } else if (action.type === "add_recipe_to_plan") {
        const recipe = RECIPES_CATALOG.find((r) => r.id === action.recipeId);
        if (!recipe) continue;
        const scale = action.scaleFactor ?? 1;
        for (const ing of recipe.ingredients) {
          addPlannedFood({
            date: action.date,
            mealType: action.mealType,
            food: ing.food,
            quantityGrams: Math.max(5, Math.round(ing.quantityGrams * scale)),
          });
        }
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
        }> = [];
        const dates = action.days.map((d) => d.date);
        for (const day of action.days) {
          for (const meal of day.meals) {
            const recipe = RECIPES_CATALOG.find((r) => r.id === meal.recipeId);
            if (!recipe) continue;
            const scale = meal.scaleFactor ?? 1;
            for (const ing of recipe.ingredients) {
              flatEntries.push({
                date: day.date,
                mealType: meal.mealType,
                food: ing.food,
                quantityGrams: Math.max(
                  5,
                  Math.round(ing.quantityGrams * scale),
                ),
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

  async function sendMessage(rawText?: string) {
    const text = (rawText ?? input).trim();
    if (!text || sending) return;

    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: "user",
      content: text,
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput("");
    setSending(true);

    // Résumé compact du plan de la semaine pour le contexte IA
    const weekSet = new Set(weekDays.map((d) => d.iso));
    const summaryMap = new Map<string, { date: string; mealType: MealType; items: string[] }>();
    for (const item of plannedItems) {
      if (!weekSet.has(item.date)) continue;
      const key = `${item.date}:${item.mealType}`;
      const existing = summaryMap.get(key) ?? {
        date: item.date,
        mealType: item.mealType,
        items: [],
      };
      existing.items.push(`${item.food.name} (${item.quantityGrams}${item.food.baseUnit})`);
      summaryMap.set(key, existing);
    }

    try {
      const res = await fetch("/api/ai/program-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: nextHistory
            .filter((m) => m.id !== "welcome")
            .slice(-12)
            .map((m) => ({ role: m.role, content: m.content })),
          todayIso: todayIso || "2026-12-07",
          weekDates: weekDays.map((d) => ({
            iso: d.iso,
            label: `${d.shortName} ${d.dayNumber}`,
          })),
          goals,
          plannedSummary: Array.from(summaryMap.values()),
          dietaryPreferences: profile?.input.dietaryPreferences ?? ["omnivore"],
        }),
      });

      const data = (await res.json()) as {
        reply?: string;
        actions?: ProgramCoachAction[];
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
      } else {
        const appliedLabels =
          Array.isArray(data.actions) && data.actions.length > 0
            ? executeActions(data.actions)
            : [];

        setMessages((prev) => [
          ...prev,
          {
            id: crypto.randomUUID(),
            role: "assistant",
            content: data.reply!,
            appliedLabels,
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
          "Conversation réinitialisée ! Que souhaites-tu ajuster dans ton programme ?",
      },
    ]);
  }

  return (
    <>
      {/* Bouton flottant discret */}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="fixed bottom-20 right-4 z-40 inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground shadow-lg transition-transform hover:scale-105 hover:opacity-95 md:bottom-6 md:right-6"
          aria-label="Ouvrir le Coach Programme IA"
        >
          <Sparkles className="h-4 w-4" />
          <span>Coach IA</span>
        </button>
      )}

      {/* Fenêtre de chat Coach Programme IA */}
      {open && (
        <div className="fixed bottom-20 right-4 z-50 flex h-[520px] max-h-[76vh] w-[370px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl md:bottom-6 md:right-6">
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
                  Modifie tes objectifs &amp; ton plan en direct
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
                    "max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed",
                    msg.role === "user"
                      ? "rounded-br-sm bg-primary text-primary-foreground"
                      : "rounded-bl-sm border border-border bg-background text-foreground",
                  )}
                >
                  {msg.content}
                </div>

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
              </div>
            ))}

            {sending && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                <span>Le Coach IA ajuste ton programme...</span>
              </div>
            )}

            {/* Suggestions rapides au début */}
            {messages.length === 1 && !sending && (
              <div className="space-y-1.5 pt-2">
                <p className="text-[11px] font-medium text-muted-foreground">
                  Exemples de demandes :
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
              placeholder={`Ex : passe à 1850 kcal, change mon ${MEAL_TYPES[2]!.label.toLowerCase()}...`}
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
