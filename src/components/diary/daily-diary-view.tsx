"use client";

import { useMemo, useState } from "react";
import {
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Droplets,
  Flame,
  Minus,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { FoodIntelBadge } from "@/components/ai/food-intel-badge";
import { EditGoalsModal } from "@/components/diary/edit-goals-modal";
import { QuickNlMealBar } from "@/components/diary/quick-nl-meal-bar";
import { SuggestMealModal } from "@/components/diary/suggest-meal-modal";
import { FoodSearchPanel } from "@/components/foods/food-search-panel";
import { LiveActivityBanner } from "@/components/notifications/live-activity-banner";
import {
  MEAL_TYPES,
  formatFrenchDateLabel,
  shiftIsoDate,
  useDiary,
  type MealType,
} from "@/modules/diary";
import {
  computeDailyReferencePercentages,
  computeMacroDistribution,
  getNutrientsByCategory,
  sumNutrition,
  type NutrientCategory,
} from "@/modules/nutrition";
import { cn } from "@/lib/utils";

const DETAIL_SECTIONS: Array<{ category: NutrientCategory; title: string }> = [
  { category: "fatty_acids", title: "Acides gras détaillés" },
  { category: "mineral", title: "Minéraux" },
  { category: "vitamin", title: "Vitamines" },
];

const DIET_MODE_LABELS = {
  deficit: "Déficit calorique (Régime)",
  maintenance: "Maintien du poids",
  surplus: "Prise de masse",
} as const;

type EditableCard = "calories" | "protein" | "carbsFat" | "water";

export function DailyDiaryView() {
  const [dateOverride, setDateOverride] = useState<string | null>(null);
  const [modalMealType, setModalMealType] = useState<MealType | null>(null);
  const [editingGoals, setEditingGoals] = useState(false);
  const [suggestOpen, setSuggestOpen] = useState(false);

  // Édition inline par carte (uniquement la métrique cliquée)
  const [editingCard, setEditingCard] = useState<EditableCard | null>(null);
  const [draftVal, setDraftVal] = useState("");
  const [draftVal2, setDraftVal2] = useState("");
  const [draftVal3, setDraftVal3] = useState("");

  const {
    todayIso,
    suggestedMeal,
    customFoods,
    goals,
    getDayEntries,
    getDayTotals,
    getDayWater,
    addFoodToMeal,
    removeEntry,
    addWater,
    updateGoals,
  } = useDiary();

  function startInlineEdit(card: EditableCard) {
    setEditingCard(card);
    if (card === "calories") {
      setDraftVal(String(goals.targetCalories));
    } else if (card === "protein") {
      setDraftVal(String(goals.targetProteinG));
    } else if (card === "carbsFat") {
      setDraftVal(String(goals.targetCarbsG));
      setDraftVal2(String(goals.targetFatG));
      setDraftVal3(String(goals.targetFiberG));
    } else if (card === "water") {
      setDraftVal(String(goals.targetWaterMl));
    }
  }

  function saveInlineEdit(e?: React.FormEvent) {
    e?.preventDefault();
    const parsePos = (raw: string, fallback: number) => {
      const n = Number.parseFloat(raw);
      return Number.isFinite(n) && n > 0 ? Math.round(n) : fallback;
    };

    if (editingCard === "calories") {
      updateGoals({ targetCalories: parsePos(draftVal, goals.targetCalories) });
    } else if (editingCard === "protein") {
      updateGoals({ targetProteinG: parsePos(draftVal, goals.targetProteinG) });
    } else if (editingCard === "carbsFat") {
      updateGoals({
        targetCarbsG: parsePos(draftVal, goals.targetCarbsG),
        targetFatG: parsePos(draftVal2, goals.targetFatG),
        targetFiberG: parsePos(draftVal3, goals.targetFiberG),
      });
    } else if (editingCard === "water") {
      updateGoals({ targetWaterMl: parsePos(draftVal, goals.targetWaterMl) });
    }
    setEditingCard(null);
  }

  const selectedDate = dateOverride ?? todayIso;

  const dayEntries = useMemo(
    () => getDayEntries(selectedDate),
    [getDayEntries, selectedDate],
  );
  const totals = useMemo(
    () => getDayTotals(selectedDate),
    [getDayTotals, selectedDate],
  );
  const waterMl = getDayWater(selectedDate);

  const percentages = useMemo(
    () =>
      computeDailyReferencePercentages(totals, {
        calories: goals.targetCalories,
        protein: goals.targetProteinG,
        carbs: goals.targetCarbsG,
        fat: goals.targetFatG,
        fiber: goals.targetFiberG,
      }),
    [totals, goals],
  );

  const distribution = useMemo(
    () => computeMacroDistribution(totals),
    [totals],
  );

  const caloriesRemaining = goals.targetCalories - totals.calories;
  const isOverCalories = caloriesRemaining < 0;

  return (
    <div className="space-y-6">
      {/* Carte persistante style Live Activity iPhone */}
      {selectedDate === todayIso && (
        <LiveActivityBanner
          onQuickLogMeal={(mealType) => setModalMealType(mealType)}
        />
      )}

      {/* Barre supérieure : Date & Mode régime */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">
              {DIET_MODE_LABELS[goals.mode]}
            </span>
            <button
              type="button"
              onClick={() => setEditingGoals(true)}
              className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2.5 py-0.5 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
              title="Modifier mes objectifs"
            >
              <Pencil className="h-3 w-3" />
              Modifier mes objectifs
            </button>
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight capitalize">
            {formatFrenchDateLabel(selectedDate, todayIso)}
          </h1>
          <p className="text-xs text-muted-foreground">{selectedDate || "Chargement..."}</p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex items-center rounded-2xl border border-border/80 bg-card p-1 shadow-2xs">
            <button
              type="button"
              disabled={!selectedDate}
              onClick={() => setDateOverride(shiftIsoDate(selectedDate, -1))}
              className="rounded-xl p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40"
              aria-label="Jour précédent"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setDateOverride(null)}
              className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-foreground transition-colors hover:text-primary"
            >
              <Calendar className="h-3.5 w-3.5 text-primary" />
              {selectedDate === todayIso ? "Aujourd'hui" : "Revenir"}
            </button>
            <button
              type="button"
              disabled={!selectedDate}
              onClick={() => setDateOverride(shiftIsoDate(selectedDate, 1))}
              className="rounded-xl p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40"
              aria-label="Jour suivant"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setSuggestOpen(true)}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-2xl border border-primary/25 bg-primary/10 px-3.5 py-2 text-sm font-semibold text-primary transition-all hover:bg-primary/18"
            title="L'IA te propose quoi manger selon tes macros restantes"
          >
            <Sparkles className="h-4 w-4 shrink-0" />
            <span className="hidden sm:inline">Que manger ?</span>
          </button>

          <button
            type="button"
            onClick={() => setModalMealType(suggestedMeal.mealType)}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-all hover:brightness-105"
          >
            <Plus className="h-4 w-4 shrink-0" />
            {suggestedMeal.buttonLabel}
          </button>
        </div>
      </div>

      {/* Cartes synthèse : Calories, Protéines, Glucides, Lipides & Hydratation */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* CARTE CALORIES */}
        <Card className="hover:border-primary/25 hover:shadow-md">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardDescription>Calories</CardDescription>
              <div className="flex items-center gap-1.5">
                {editingCard !== "calories" && (
                  <button
                    type="button"
                    onClick={() => startInlineEdit("calories")}
                    className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    aria-label="Modifier l'objectif calories"
                    title="Modifier uniquement les calories"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                )}
                <Flame className="h-4 w-4 text-orange-500" />
              </div>
            </div>
            {editingCard === "calories" ? (
              <form
                onSubmit={saveInlineEdit}
                onKeyDown={(e) => e.key === "Escape" && setEditingCard(null)}
                className="flex items-center gap-1.5 pt-1"
              >
                <input
                  type="number"
                  min={500}
                  max={10000}
                  autoFocus
                  value={draftVal}
                  onChange={(e) => setDraftVal(e.target.value)}
                  className="w-24 rounded-lg border border-primary bg-background px-2 py-1 text-base font-bold tabular-nums outline-none"
                />
                <span className="text-xs text-muted-foreground">kcal</span>
                <button
                  type="submit"
                  className="rounded-lg bg-primary p-1.5 text-primary-foreground hover:opacity-90"
                  aria-label="Valider"
                >
                  <Check className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setEditingCard(null)}
                  className="rounded-lg border border-border p-1.5 text-muted-foreground hover:bg-muted"
                  aria-label="Annuler"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </form>
            ) : (
              <CardTitle className="tabular-nums text-2xl">
                {totals.calories}{" "}
                <span className="text-sm font-normal text-muted-foreground">
                  / {goals.targetCalories} kcal
                </span>
              </CardTitle>
            )}
          </CardHeader>
          <CardContent className="space-y-2">
            <Progress
              value={percentages.calories ?? 0}
              indicatorClassName={
                isOverCalories ? "bg-rose-500" : "bg-orange-500"
              }
            />
            <p
              className={cn(
                "tabular-nums text-xs font-medium",
                isOverCalories
                  ? "text-rose-600 dark:text-rose-400"
                  : "text-muted-foreground",
              )}
            >
              {isOverCalories
                ? `+${Math.abs(caloriesRemaining)} kcal au-dessus de l'objectif`
                : `Reste ${caloriesRemaining} kcal`}
            </p>
          </CardContent>
        </Card>

        {/* CARTE PROTÉINES */}
        <Card className="hover:border-primary/25 hover:shadow-md">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardDescription>Protéines</CardDescription>
              {editingCard !== "protein" && (
                <button
                  type="button"
                  onClick={() => startInlineEdit("protein")}
                  className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  aria-label="Modifier l'objectif protéines"
                  title="Modifier uniquement les protéines"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            {editingCard === "protein" ? (
              <form
                onSubmit={saveInlineEdit}
                onKeyDown={(e) => e.key === "Escape" && setEditingCard(null)}
                className="flex items-center gap-1.5 pt-1"
              >
                <input
                  type="number"
                  min={10}
                  max={500}
                  autoFocus
                  value={draftVal}
                  onChange={(e) => setDraftVal(e.target.value)}
                  className="w-20 rounded-lg border border-primary bg-background px-2 py-1 text-base font-bold tabular-nums outline-none"
                />
                <span className="text-xs text-muted-foreground">g</span>
                <button
                  type="submit"
                  className="rounded-lg bg-primary p-1.5 text-primary-foreground hover:opacity-90"
                  aria-label="Valider"
                >
                  <Check className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setEditingCard(null)}
                  className="rounded-lg border border-border p-1.5 text-muted-foreground hover:bg-muted"
                  aria-label="Annuler"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </form>
            ) : (
              <CardTitle className="tabular-nums text-2xl">
                {totals.protein} g{" "}
                <span className="text-sm font-normal text-muted-foreground">
                  / {goals.targetProteinG} g
                </span>
              </CardTitle>
            )}
          </CardHeader>
          <CardContent className="space-y-2">
            <Progress
              value={percentages.protein ?? 0}
              indicatorClassName="bg-emerald-500"
            />
            <p className="tabular-nums text-xs text-muted-foreground">
              {percentages.protein ?? 0}% • {distribution.proteinPct}% de l&apos;énergie
            </p>
          </CardContent>
        </Card>

        {/* CARTE GLUCIDES & LIPIDES */}
        <Card className="hover:border-primary/25 hover:shadow-md">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardDescription>Glucides &amp; Lipides</CardDescription>
              {editingCard !== "carbsFat" && (
                <button
                  type="button"
                  onClick={() => startInlineEdit("carbsFat")}
                  className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  aria-label="Modifier l'objectif glucides et lipides"
                  title="Modifier uniquement glucides, lipides et fibres"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            {editingCard === "carbsFat" ? (
              <form
                onSubmit={saveInlineEdit}
                onKeyDown={(e) => e.key === "Escape" && setEditingCard(null)}
                className="space-y-2 pt-1"
              >
                <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                  <label className="space-y-0.5">
                    <span className="text-muted-foreground">Gluc. (g)</span>
                    <input
                      type="number"
                      min={0}
                      max={1000}
                      autoFocus
                      value={draftVal}
                      onChange={(e) => setDraftVal(e.target.value)}
                      className="w-full rounded-lg border border-primary bg-background px-1.5 py-1 text-xs font-bold tabular-nums outline-none"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-muted-foreground">Lip. (g)</span>
                    <input
                      type="number"
                      min={10}
                      max={400}
                      value={draftVal2}
                      onChange={(e) => setDraftVal2(e.target.value)}
                      className="w-full rounded-lg border border-border bg-background px-1.5 py-1 text-xs font-bold tabular-nums outline-none focus:border-primary"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-muted-foreground">Fib. (g)</span>
                    <input
                      type="number"
                      min={5}
                      max={150}
                      value={draftVal3}
                      onChange={(e) => setDraftVal3(e.target.value)}
                      className="w-full rounded-lg border border-border bg-background px-1.5 py-1 text-xs font-bold tabular-nums outline-none focus:border-primary"
                    />
                  </label>
                </div>
                <div className="flex justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => setEditingCard(null)}
                    className="rounded-lg border border-border px-2 py-1 text-[11px] text-muted-foreground hover:bg-muted"
                  >
                    Annuler
                  </button>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1 text-[11px] font-semibold text-primary-foreground hover:opacity-90"
                  >
                    <Check className="h-3 w-3" />
                    OK
                  </button>
                </div>
              </form>
            ) : (
              <CardTitle className="tabular-nums text-lg">
                G {totals.carbs}g{" "}
                <span className="text-xs font-normal text-muted-foreground">
                  /{goals.targetCarbsG}
                </span>{" "}
                • L {totals.fat}g{" "}
                <span className="text-xs font-normal text-muted-foreground">
                  /{goals.targetFatG}
                </span>
              </CardTitle>
            )}
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <Progress
                value={percentages.carbs ?? 0}
                indicatorClassName="bg-sky-500"
              />
              <Progress
                value={percentages.fat ?? 0}
                indicatorClassName="bg-amber-500"
              />
            </div>
            <p className="tabular-nums text-xs text-muted-foreground">
              Fibres : {totals.fiber}/{goals.targetFiberG}g • Sucres : {totals.sugars}g
            </p>
          </CardContent>
        </Card>

        {/* CARTE HYDRATATION */}
        <Card className="hover:border-primary/25 hover:shadow-md">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardDescription>Hydratation</CardDescription>
              <div className="flex items-center gap-1.5">
                {editingCard !== "water" && (
                  <button
                    type="button"
                    onClick={() => startInlineEdit("water")}
                    className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    aria-label="Modifier l'objectif hydratation"
                    title="Modifier uniquement l'hydratation"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                )}
                <Droplets className="h-4 w-4 text-cyan-500" />
              </div>
            </div>
            {editingCard === "water" ? (
              <form
                onSubmit={saveInlineEdit}
                onKeyDown={(e) => e.key === "Escape" && setEditingCard(null)}
                className="flex items-center gap-1.5 pt-1"
              >
                <input
                  type="number"
                  min={500}
                  max={8000}
                  step={100}
                  autoFocus
                  value={draftVal}
                  onChange={(e) => setDraftVal(e.target.value)}
                  className="w-24 rounded-lg border border-primary bg-background px-2 py-1 text-base font-bold tabular-nums outline-none"
                />
                <span className="text-xs text-muted-foreground">ml</span>
                <button
                  type="submit"
                  className="rounded-lg bg-primary p-1.5 text-primary-foreground hover:opacity-90"
                  aria-label="Valider"
                >
                  <Check className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setEditingCard(null)}
                  className="rounded-lg border border-border p-1.5 text-muted-foreground hover:bg-muted"
                  aria-label="Annuler"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </form>
            ) : (
              <CardTitle className="tabular-nums text-2xl">
                {(waterMl / 1000).toFixed(2)} L{" "}
                <span className="text-sm font-normal text-muted-foreground">
                  / {(goals.targetWaterMl / 1000).toFixed(1)} L
                </span>
              </CardTitle>
            )}
          </CardHeader>
          <CardContent className="space-y-2.5">
            <Progress
              value={(waterMl / Math.max(1, goals.targetWaterMl)) * 100}
              indicatorClassName="bg-cyan-500"
            />
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => addWater(selectedDate, -250)}
                className="rounded-lg border border-border p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                aria-label="Retirer 250 ml"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => addWater(selectedDate, 250)}
                className="flex-1 rounded-lg bg-cyan-500/10 py-1 text-xs font-medium text-cyan-700 hover:bg-cyan-500/20 dark:text-cyan-300"
              >
                +250 ml
              </button>
              <button
                type="button"
                onClick={() => addWater(selectedDate, 500)}
                className="flex-1 rounded-lg bg-cyan-500/10 py-1 text-xs font-medium text-cyan-700 hover:bg-cyan-500/20 dark:text-cyan-300"
              >
                +500 ml
              </button>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Saisie rapide en langage naturel / dictée vocale (Agent #3) */}
      <QuickNlMealBar
        selectedDate={selectedDate}
        defaultMealType={suggestedMeal.mealType}
        onAddFood={addFoodToMeal}
      />

      {/* Sections Repas du jour */}
      <div className="grid gap-4 lg:grid-cols-2">
        {MEAL_TYPES.map((meal) => {
          const items = dayEntries.filter((e) => e.mealType === meal.id);
          const mealTotals = sumNutrition(items.map((i) => i.nutritionSnapshot));

          return (
            <Card key={meal.id}>
              <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
                <div>
                  <CardTitle>{meal.label}</CardTitle>
                  <CardDescription className="tabular-nums">
                    {items.length === 0
                      ? meal.placeholder
                      : `${mealTotals.calories} kcal • P ${mealTotals.protein}g • G ${mealTotals.carbs}g • L ${mealTotals.fat}g`}
                  </CardDescription>
                </div>
                <button
                  type="button"
                  onClick={() => setModalMealType(meal.id)}
                  className="inline-flex items-center gap-1 rounded-xl bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/20"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Ajouter
                </button>
              </CardHeader>

              <CardContent>
                {items.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border px-4 py-5 text-center text-xs text-muted-foreground">
                    Aucun aliment enregistré pour ce repas.
                  </div>
                ) : (
                  <ul className="divide-y divide-border/70">
                    {items.map((item) => (
                      <li
                        key={item.id}
                        className="py-2.5 first:pt-0 last:pb-0"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-foreground">
                              {item.label}
                            </p>
                            <p className="truncate text-xs text-muted-foreground tabular-nums">
                              {item.quantityGrams} {item.baseUnit} • P{" "}
                              {item.nutritionSnapshot.protein}g • G{" "}
                              {item.nutritionSnapshot.carbs}g • L{" "}
                              {item.nutritionSnapshot.fat}g
                            </p>
                          </div>

                          <div className="flex shrink-0 items-center gap-2">
                            <span className="tabular-nums text-sm font-semibold">
                              {item.nutritionSnapshot.calories} kcal
                            </span>
                            <button
                              type="button"
                              onClick={() => removeEntry(item.id)}
                              className="rounded-lg p-1.5 text-muted-foreground hover:bg-rose-500/10 hover:text-rose-600"
                              aria-label={`Supprimer ${item.label}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        <FoodIntelBadge
                          status={item.enrichmentStatus}
                          intel={item.aiIntel}
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Détail complet des 38 micronutriments */}
      <div className="grid gap-4 lg:grid-cols-3">
        {DETAIL_SECTIONS.map(({ category, title }) => {
          const nutrients = getNutrientsByCategory(category);
          return (
            <Card key={category}>
              <CardHeader>
                <CardTitle>{title}</CardTitle>
                <CardDescription>
                  Cumul du jour vs VNR adulte (EFSA / ANSES)
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {nutrients.map((meta) => {
                  const amount = totals[meta.key];
                  const pct = percentages[meta.key];
                  const isOverLimit =
                    meta.isUpperLimit && pct !== null && pct > 100;

                  return (
                    <div key={meta.key} className="space-y-1">
                      <div className="flex items-baseline justify-between text-xs">
                        <span className="font-medium text-foreground">
                          {meta.shortLabel}
                        </span>
                        <span className="tabular-nums text-muted-foreground">
                          <strong className="font-semibold text-foreground">
                            {amount}
                          </strong>{" "}
                          {meta.unit}
                          {meta.defaultDailyTarget
                            ? ` / ${meta.defaultDailyTarget} ${meta.unit}`
                            : ""}
                          {pct !== null ? ` (${pct}%)` : ""}
                        </span>
                      </div>
                      <Progress
                        value={pct ?? 0}
                        className="h-1.5"
                        indicatorClassName={
                          isOverLimit
                            ? "bg-rose-500"
                            : pct !== null && pct >= 100
                              ? "bg-emerald-500"
                              : "bg-primary/80"
                        }
                      />
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Modale d'édition rapide des objectifs */}
      {editingGoals && (
        <EditGoalsModal
          goals={goals}
          onSave={updateGoals}
          onClose={() => setEditingGoals(false)}
        />
      )}

      {/* Modale Agent #2 : Que manger pour finir ma journée ? */}
      {suggestOpen && (
        <SuggestMealModal
          selectedDate={selectedDate}
          initialMealType={suggestedMeal.mealType}
          remainingCalories={goals.targetCalories - totals.calories}
          remainingProtein={goals.targetProteinG - totals.protein}
          remainingCarbs={goals.targetCarbsG - totals.carbs}
          remainingFat={goals.targetFatG - totals.fat}
          onAddFood={addFoodToMeal}
          onClose={() => setSuggestOpen(false)}
        />
      )}

      {/* Modale d'ajout rapide d'aliment */}
      {modalMealType && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          onClick={() => setModalMealType(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-border bg-card p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold">
                  Ajouter un aliment —{" "}
                  {MEAL_TYPES.find((m) => m.id === modalMealType)?.label}
                </h2>
                <p className="text-xs text-muted-foreground">
                  Recherche dans Ciqual (aliments bruts) et Open Food Facts (produits du commerce).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalMealType(null)}
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                aria-label="Fermer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <FoodSearchPanel
              compact
              defaultDate={selectedDate}
              defaultMealType={modalMealType}
              customFoods={customFoods}
              onAddFood={addFoodToMeal}
              onClose={() => setModalMealType(null)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
