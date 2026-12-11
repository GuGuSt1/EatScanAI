"use client";

import { useMemo, useState } from "react";
import {
  CalendarCheck2,
  Check,
  CheckCheck,
  CheckCircle2,
  ChefHat,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  Flame,
  Loader2,
  Plus,
  Search,
  ShoppingCart,
  Sparkles,
  Target,
  Trash2,
  Wand2,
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
import { FoodSearchPanel } from "@/components/foods/food-search-panel";
import { MEAL_TYPES, shiftIsoDate, type MealType } from "@/modules/diary";
import { sumNutrition } from "@/modules/nutrition";
import { useOnboardingProfile } from "@/modules/onboarding/use-onboarding-profile";
import {
  buildWeeklyShoppingList,
  computeWeekProgress,
  formatShoppingListText,
  formatWeekRangeLabel,
  getWeekDays,
  getWeekStartMonday,
  groupPlannedMealEntries,
  useWeeklyPlan,
} from "@/modules/planner";
import { RECIPES_CATALOG, useRecipes } from "@/modules/recipes";
import { cn } from "@/lib/utils";

export function WeeklyPlanView() {
  const {
    items,
    todayIso,
    customFoods,
    goals,
    addPlannedFood,
    addPlannedRecipe,
    removePlannedItem,
    removePlannedRecipeGroup,
    togglePlannedItem,
    togglePlannedRecipeGroup,
    checkAllInMeal,
    copyDayToDates,
    applyStarterTemplate,
    applyGeneratedWeekPlan,
    clearDayPlan,
  } = useWeeklyPlan();
  const { recipes: savedRecipes } = useRecipes();
  const { profile } = useOnboardingProfile();

  const [weekMondayOverride, setWeekMondayOverride] = useState<string | null>(
    null,
  );
  const [selectedDayOverride, setSelectedDayOverride] = useState<string | null>(
    null,
  );
  const [modalMealType, setModalMealType] = useState<MealType | null>(null);
  const [modalTab, setModalTab] = useState<"foods" | "recipes">("foods");
  const [recipeSearch, setRecipeSearch] = useState("");
  const [expandedRecipeGroups, setExpandedRecipeGroups] = useState<
    Record<string, boolean>
  >({});
  const [generatingWeek, setGeneratingWeek] = useState(false);
  const [shoppingOpen, setShoppingOpen] = useState(false);
  const [checkedShoppingKeys, setCheckedShoppingKeys] = useState<
    Record<string, boolean>
  >({});
  const [toast, setToast] = useState<string | null>(null);

  const currentWeekMonday = useMemo(
    () => (todayIso ? getWeekStartMonday(todayIso) : ""),
    [todayIso],
  );
  const activeMonday = weekMondayOverride ?? currentWeekMonday;

  const weekDays = useMemo(
    () => (activeMonday ? getWeekDays(activeMonday) : []),
    [activeMonday],
  );

  const selectedDate = useMemo(() => {
    if (selectedDayOverride && weekDays.some((d) => d.iso === selectedDayOverride)) {
      return selectedDayOverride;
    }
    if (todayIso && weekDays.some((d) => d.iso === todayIso)) {
      return todayIso;
    }
    return weekDays[0]?.iso ?? "";
  }, [selectedDayOverride, todayIso, weekDays]);

  const weekSummary = useMemo(
    () => computeWeekProgress(weekDays, items),
    [weekDays, items],
  );

  const dayItems = useMemo(
    () => items.filter((item) => item.date === selectedDate),
    [items, selectedDate],
  );

  const dayPlannedTotals = useMemo(
    () => sumNutrition(dayItems.map((i) => i.plannedNutrition)),
    [dayItems],
  );

  const dayConsumedTotals = useMemo(
    () =>
      sumNutrition(
        dayItems.filter((i) => i.checked).map((i) => i.plannedNutrition),
      ),
    [dayItems],
  );

  const activeDayInfo = weekDays.find((d) => d.iso === selectedDate);

  const shoppingGroups = useMemo(
    () =>
      buildWeeklyShoppingList(
        weekDays.map((d) => d.iso),
        items,
      ),
    [weekDays, items],
  );

  function notify(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 3200);
  }

  async function handleGenerateAiWeek() {
    if (weekDays.length !== 7) return;
    setGeneratingWeek(true);
    try {
      let favoriteRecipeIds: string[] = [];
      try {
        const rawFav = window.localStorage.getItem(
          "eatscanai.favorite-recipes.v1",
        );
        if (rawFav) {
          const parsed = JSON.parse(rawFav);
          if (Array.isArray(parsed)) favoriteRecipeIds = parsed as string[];
        }
      } catch {
        // Ignore
      }

      const res = await fetch("/api/ai/plan-week", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          weekDates: weekDays.map((d) => d.iso),
          targetCalories: goals.targetCalories,
          targetProteinG: goals.targetProteinG,
          dietaryPreferences: profile?.input.dietaryPreferences ?? ["omnivore"],
          mealsPerDay: profile?.input.mealsPerDay ?? 4,
          favoriteRecipeIds,
        }),
      });

      if (!res.ok) {
        notify("Impossible de générer la semaine IA pour le moment.");
        return;
      }

      const data = (await res.json()) as {
        coachNote?: string;
        days?: Array<{
          date: string;
          meals: Array<{
            mealType: MealType;
            recipeId: string;
            scaleFactor: number;
          }>;
        }>;
      };

      const recipeById = new Map(RECIPES_CATALOG.map((r) => [r.id, r]));
      const flatEntries: Array<{
        date: string;
        mealType: MealType;
        food: (typeof RECIPES_CATALOG)[number]["ingredients"][number]["food"];
        quantityGrams: number;
        recipeGroupId: string;
        recipeId: string;
        recipeName: string;
      }> = [];

      for (const day of data.days ?? []) {
        for (const meal of day.meals) {
          const recipe = recipeById.get(meal.recipeId);
          if (!recipe) continue;
          const factor = meal.scaleFactor || 1;
          const groupId = crypto.randomUUID();
          for (const ing of recipe.ingredients) {
            flatEntries.push({
              date: day.date,
              mealType: meal.mealType,
              food: ing.food,
              quantityGrams: Math.max(5, Math.round(ing.quantityGrams * factor)),
              recipeGroupId: groupId,
              recipeId: recipe.id,
              recipeName: recipe.name,
            });
          }
        }
      }

      if (flatEntries.length > 0) {
        applyGeneratedWeekPlan(
          weekDays.map((d) => d.iso),
          flatEntries,
        );
        notify(
          data.coachNote ??
            "Semaine sur-mesure générée par l'Agent IA ! Ta liste de courses est prête.",
        );
      }
    } catch {
      notify("Erreur réseau lors de la génération du plan IA.");
    } finally {
      setGeneratingWeek(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* En-tête & navigation de semaine */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">
            <CalendarCheck2 className="h-3.5 w-3.5" />
            Synchronisé avec le Journal
          </span>
          <h1 className="mt-1.5 text-2xl font-bold tracking-tight">
            Plan de la semaine
          </h1>
          <p className="text-sm text-muted-foreground">
            Planifie tes repas de la semaine puis coche chaque aliment dès que tu l&apos;as mangé pour remplir ton objectif.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={generatingWeek || weekDays.length !== 7}
            onClick={handleGenerateAiWeek}
            className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground shadow-xs hover:opacity-90 disabled:opacity-50"
          >
            {generatingWeek ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Wand2 className="h-3.5 w-3.5" />
            )}
            Générer ma semaine IA
          </button>

          <button
            type="button"
            onClick={() => setShoppingOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2 text-xs font-medium text-foreground hover:bg-muted"
          >
            <ShoppingCart className="h-3.5 w-3.5 text-primary" />
            Courses
          </button>

          <div className="inline-flex items-center rounded-xl border border-border bg-card p-1">
            <button
              type="button"
              disabled={!activeMonday}
              onClick={() => {
                const prev = shiftIsoDate(activeMonday, -7);
                setWeekMondayOverride(prev);
                setSelectedDayOverride(prev);
              }}
              className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40"
              aria-label="Semaine précédente"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setWeekMondayOverride(null);
                setSelectedDayOverride(null);
              }}
              className="px-3 py-1 text-xs font-medium text-foreground hover:text-primary"
            >
              {formatWeekRangeLabel(activeMonday)}
            </button>
            <button
              type="button"
              disabled={!activeMonday}
              onClick={() => {
                const next = shiftIsoDate(activeMonday, 7);
                setWeekMondayOverride(next);
                setSelectedDayOverride(next);
              }}
              className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40"
              aria-label="Semaine suivante"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {toast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm font-medium text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* Cartes Objectif Semaine */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardDescription>Respect du plan semaine</CardDescription>
              <Target className="h-4 w-4 text-primary" />
            </div>
            <CardTitle className="tabular-nums text-2xl">
              {weekSummary.completionPct}%{" "}
              <span className="text-sm font-normal text-muted-foreground">
                ({weekSummary.checkedItems}/{weekSummary.totalItems} cochés)
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Progress
              value={weekSummary.completionPct}
              indicatorClassName="bg-emerald-500"
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardDescription>Calories semaine (validées)</CardDescription>
              <Flame className="h-4 w-4 text-orange-500" />
            </div>
            <CardTitle className="tabular-nums text-2xl">
              {weekSummary.consumedCalories}{" "}
              <span className="text-sm font-normal text-muted-foreground">
                / {weekSummary.plannedCalories || goals.targetCalories * 7} kcal
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Progress
              value={
                weekSummary.plannedCalories > 0
                  ? (weekSummary.consumedCalories / weekSummary.plannedCalories) * 100
                  : 0
              }
              indicatorClassName="bg-orange-500"
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardDescription>Jours complétés à 100%</CardDescription>
              <CheckCircle2 className="h-4 w-4 text-emerald-500" />
            </div>
            <CardTitle className="tabular-nums text-2xl">
              {weekSummary.completedDaysCount}{" "}
              <span className="text-sm font-normal text-muted-foreground">
                / 7 jours
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Progress
              value={(weekSummary.completedDaysCount / 7) * 100}
              indicatorClassName="bg-primary"
            />
          </CardContent>
        </Card>
      </div>

      {/* Sélecteur 7 jours (Lun -> Dim) */}
      <div className="grid grid-cols-7 gap-2">
        {weekDays.map((day) => {
          const itemsForDay = items.filter((i) => i.date === day.iso);
          const checkedForDay = itemsForDay.filter((i) => i.checked).length;
          const totalForDay = itemsForDay.length;
          const pct =
            totalForDay > 0
              ? Math.round((checkedForDay / totalForDay) * 100)
              : 0;
          const isComplete = totalForDay > 0 && checkedForDay === totalForDay;
          const isSelected = day.iso === selectedDate;
          const isToday = day.iso === todayIso;

          return (
            <button
              key={day.iso}
              type="button"
              onClick={() => setSelectedDayOverride(day.iso)}
              className={cn(
                "flex flex-col items-center gap-1 rounded-2xl border p-2.5 text-center transition-all",
                isSelected
                  ? "border-primary bg-primary/10 ring-1 ring-primary/30"
                  : "border-border bg-card hover:border-primary/40 hover:bg-muted/40",
              )}
            >
              <span
                className={cn(
                  "text-[11px] font-medium uppercase",
                  isToday ? "text-primary" : "text-muted-foreground",
                )}
              >
                {day.shortName}
              </span>
              <span className="tabular-nums text-base font-bold text-foreground">
                {day.dayNumber}
              </span>

              {isComplete ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              ) : (
                <span className="tabular-nums text-[10px] text-muted-foreground">
                  {totalForDay > 0 ? `${checkedForDay}/${totalForDay}` : "—"}
                </span>
              )}

              <div className="mt-0.5 h-1 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className={cn(
                    "h-full rounded-full transition-all",
                    isComplete ? "bg-emerald-500" : "bg-primary",
                  )}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </button>
          );
        })}
      </div>

      {/* Barre d'actions du jour sélectionné */}
      <Card>
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-bold capitalize">
              {activeDayInfo?.fullLabel ?? "Chargement..."}
            </h2>
            <p className="tabular-nums text-xs text-muted-foreground">
              Validé :{" "}
              <strong className="text-foreground">
                {dayConsumedTotals.calories} kcal
              </strong>{" "}
              / Prévu :{" "}
              <strong className="text-foreground">
                {dayPlannedTotals.calories} kcal
              </strong>{" "}
              (Objectif régime : {goals.targetCalories} kcal • P{" "}
              {dayPlannedTotals.protein}g • G {dayPlannedTotals.carbs}g • L{" "}
              {dayPlannedTotals.fat}g)
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {dayItems.length === 0 ? (
              <button
                type="button"
                disabled={!selectedDate}
                onClick={() => {
                  applyStarterTemplate([selectedDate]);
                  notify("Journée modèle équilibrée ajoutée !");
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Remplir avec un modèle régime
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    copyDayToDates(
                      selectedDate,
                      weekDays.map((d) => d.iso),
                    );
                    notify("Plan de cette journée copié sur les 6 autres jours !");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-background px-3 py-2 text-xs font-medium text-foreground hover:bg-muted"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copier sur toute la semaine
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearDayPlan(selectedDate);
                    notify("Plan de la journée vidé.");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-background px-3 py-2 text-xs font-medium text-rose-600 hover:bg-rose-500/10"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Vider
                </button>
              </>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Checklist des 4 repas du jour */}
      <div className="grid gap-4 lg:grid-cols-2">
        {MEAL_TYPES.map((meal) => {
          const mealItems = dayItems.filter((i) => i.mealType === meal.id);
          const mealPlanned = sumNutrition(
            mealItems.map((i) => i.plannedNutrition),
          );
          const uncheckedCount = mealItems.filter((i) => !i.checked).length;

          return (
            <Card key={meal.id}>
              <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
                <div>
                  <CardTitle>{meal.label}</CardTitle>
                  <CardDescription className="tabular-nums">
                    {mealItems.length === 0
                      ? "Rien de planifié pour ce repas"
                      : `${mealPlanned.calories} kcal • P ${mealPlanned.protein}g • G ${mealPlanned.carbs}g • L ${mealPlanned.fat}g`}
                  </CardDescription>
                </div>

                <div className="flex items-center gap-1.5">
                  {uncheckedCount > 0 && (
                    <button
                      type="button"
                      onClick={() => checkAllInMeal(selectedDate, meal.id)}
                      className="inline-flex items-center gap-1 rounded-xl bg-emerald-500/10 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-400"
                      title="Tout cocher comme mangé"
                    >
                      <CheckCheck className="h-3.5 w-3.5" />
                      Tout cocher
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setModalTab("foods");
                      setRecipeSearch("");
                      setModalMealType(meal.id);
                    }}
                    className="inline-flex items-center gap-1 rounded-xl bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/20"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Planifier
                  </button>
                </div>
              </CardHeader>

              <CardContent>
                {mealItems.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border px-4 py-5 text-center text-xs text-muted-foreground">
                    Clique sur <strong>+ Planifier</strong> pour préparer ce repas.
                  </div>
                ) : (
                  <ul className="space-y-2">
                    {groupPlannedMealEntries(mealItems).map((entry) => {
                      if (entry.kind === "recipe") {
                        const isExpanded = Boolean(
                          expandedRecipeGroups[entry.groupId],
                        );
                        return (
                          <li
                            key={entry.groupId}
                            className={cn(
                              "rounded-xl border p-2.5 transition-all",
                              entry.allChecked
                                ? "border-emerald-500/30 bg-emerald-500/5"
                                : "border-border bg-background hover:border-primary/40",
                            )}
                          >
                            <div className="flex items-center justify-between gap-3">
                              <button
                                type="button"
                                onClick={() =>
                                  togglePlannedRecipeGroup(entry.groupId)
                                }
                                className="flex min-w-0 flex-1 items-center gap-3 text-left"
                              >
                                <span
                                  className={cn(
                                    "flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border transition-colors",
                                    entry.allChecked
                                      ? "border-emerald-500 bg-emerald-500 text-white"
                                      : "border-border bg-card text-transparent hover:border-primary",
                                  )}
                                >
                                  <Check className="h-4 w-4" />
                                </span>

                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary/12 px-2 py-0.5 text-[10px] font-semibold text-primary">
                                      <ChefHat className="h-3 w-3" />
                                      Recette
                                    </span>
                                    <p
                                      className={cn(
                                        "truncate text-sm font-semibold",
                                        entry.allChecked
                                          ? "text-muted-foreground line-through"
                                          : "text-foreground",
                                      )}
                                    >
                                      {entry.recipeName}
                                    </p>
                                  </div>
                                  <p className="mt-0.5 truncate tabular-nums text-xs text-muted-foreground">
                                    {entry.items.length} ingrédients • P{" "}
                                    {entry.totalNutrition.protein}g • G{" "}
                                    {entry.totalNutrition.carbs}g • L{" "}
                                    {entry.totalNutrition.fat}g
                                  </p>
                                </div>
                              </button>

                              <div className="flex shrink-0 items-center gap-1.5">
                                <span
                                  className={cn(
                                    "tabular-nums text-sm font-semibold",
                                    entry.allChecked
                                      ? "text-emerald-600 dark:text-emerald-400"
                                      : "text-foreground",
                                  )}
                                >
                                  {entry.totalNutrition.calories} kcal
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedRecipeGroups((prev) => ({
                                      ...prev,
                                      [entry.groupId]: !isExpanded,
                                    }))
                                  }
                                  className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                                  aria-label={
                                    isExpanded
                                      ? "Masquer les ingrédients"
                                      : "Voir les ingrédients"
                                  }
                                  title="Voir le détail des ingrédients"
                                >
                                  {isExpanded ? (
                                    <ChevronUp className="h-3.5 w-3.5" />
                                  ) : (
                                    <ChevronDown className="h-3.5 w-3.5" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    removePlannedRecipeGroup(entry.groupId)
                                  }
                                  className="rounded-lg p-1.5 text-muted-foreground hover:bg-rose-500/10 hover:text-rose-600"
                                  aria-label={`Retirer la recette ${entry.recipeName} du plan`}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>

                            {isExpanded && (
                              <ul className="mt-2 space-y-1 border-t border-border/70 pl-9 pt-2 text-[11px] text-muted-foreground">
                                {entry.items.map((sub) => (
                                  <li
                                    key={sub.id}
                                    className="flex items-center justify-between gap-2 tabular-nums"
                                  >
                                    <span className="truncate">
                                      • {sub.food.name}
                                    </span>
                                    <span className="shrink-0">
                                      {sub.quantityGrams} {sub.food.baseUnit} (
                                      {sub.plannedNutrition.calories} kcal)
                                    </span>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </li>
                        );
                      }

                      const item = entry.item;
                      return (
                        <li
                          key={item.id}
                          className={cn(
                            "rounded-xl border p-2.5 transition-all",
                            item.checked
                              ? "border-emerald-500/30 bg-emerald-500/5"
                              : "border-border bg-background hover:border-primary/40",
                          )}
                        >
                          <div className="flex items-center justify-between gap-3">
                            <button
                              type="button"
                              onClick={() => togglePlannedItem(item.id)}
                              className="flex min-w-0 flex-1 items-center gap-3 text-left"
                            >
                              <span
                                className={cn(
                                  "flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border transition-colors",
                                  item.checked
                                    ? "border-emerald-500 bg-emerald-500 text-white"
                                    : "border-border bg-card text-transparent hover:border-primary",
                                )}
                              >
                                <Check className="h-4 w-4" />
                              </span>

                              <div className="min-w-0 flex-1">
                                <p
                                  className={cn(
                                    "truncate text-sm font-medium",
                                    item.checked
                                      ? "text-muted-foreground line-through"
                                      : "text-foreground",
                                  )}
                                >
                                  {item.food.name}
                                </p>
                                <p className="truncate tabular-nums text-xs text-muted-foreground">
                                  {item.quantityGrams} {item.food.baseUnit} • P{" "}
                                  {item.plannedNutrition.protein}g • G{" "}
                                  {item.plannedNutrition.carbs}g • L{" "}
                                  {item.plannedNutrition.fat}g
                                </p>
                              </div>
                            </button>

                            <div className="flex shrink-0 items-center gap-2">
                              <span
                                className={cn(
                                  "tabular-nums text-sm font-semibold",
                                  item.checked
                                    ? "text-emerald-600 dark:text-emerald-400"
                                    : "text-foreground",
                                )}
                              >
                                {item.plannedNutrition.calories} kcal
                              </span>
                              <button
                                type="button"
                                onClick={() => removePlannedItem(item.id)}
                                className="rounded-lg p-1.5 text-muted-foreground hover:bg-rose-500/10 hover:text-rose-600"
                                aria-label={`Retirer ${item.food.name} du plan`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          <div className="pl-9">
                            <FoodIntelBadge
                              status={item.enrichmentStatus}
                              intel={item.aiIntel}
                            />
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Modale Liste de courses consolidée de la semaine */}
      {shoppingOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          onClick={() => setShoppingOpen(false)}
        >
          <div
            className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-border bg-card p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 text-base font-bold">
                  <ShoppingCart className="h-4 w-4 text-primary" />
                  Liste de courses de la semaine
                </h2>
                <p className="text-xs text-muted-foreground">
                  {formatWeekRangeLabel(activeMonday)} • Quantités cumulées sur les 7 jours
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShoppingOpen(false)}
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {shoppingGroups.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
                Planifie des repas (ou clique sur « Générer ma semaine IA ») pour obtenir automatiquement ta liste de courses.
              </p>
            ) : (
              <div className="space-y-4">
                {shoppingGroups.map((group) => (
                  <div key={group.category} className="space-y-1.5">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-primary">
                      {group.category}
                    </h3>
                    <ul className="space-y-1">
                      {group.items.map((entry) => {
                        const checked = Boolean(checkedShoppingKeys[entry.key]);
                        return (
                          <li key={entry.key}>
                            <button
                              type="button"
                              onClick={() =>
                                setCheckedShoppingKeys((prev) => ({
                                  ...prev,
                                  [entry.key]: !prev[entry.key],
                                }))
                              }
                              className={cn(
                                "flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition-colors",
                                checked
                                  ? "border-emerald-500/30 bg-emerald-500/5 text-muted-foreground line-through"
                                  : "border-border bg-background hover:bg-muted/40",
                              )}
                            >
                              <span className="truncate pr-2 font-medium">
                                {entry.name}
                              </span>
                              <span className="shrink-0 tabular-nums font-bold text-foreground">
                                {entry.totalGrams} {entry.unit}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}

                <div className="flex justify-end gap-2 border-t border-border pt-3">
                  <button
                    type="button"
                    onClick={() => {
                      const text = formatShoppingListText(shoppingGroups);
                      void navigator.clipboard?.writeText(text);
                      notify("Liste de courses copiée dans le presse-papiers !");
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Copier la liste
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modale d'ajout au plan */}
      {modalMealType && selectedDate && (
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
                  Planifier —{" "}
                  {MEAL_TYPES.find((m) => m.id === modalMealType)?.label} (
                  {activeDayInfo?.fullLabel})
                </h2>
                <p className="text-xs text-muted-foreground">
                  L&apos;aliment sera ajouté à ta checklist. Il comptera dans ton Journal dès que tu le cocheras !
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

            <div className="mb-4 inline-flex rounded-xl border border-border bg-muted/60 p-1">
              <button
                type="button"
                onClick={() => setModalTab("foods")}
                className={cn(
                  "rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors",
                  modalTab === "foods"
                    ? "bg-card text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                Aliments
              </button>
              <button
                type="button"
                onClick={() => setModalTab("recipes")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors",
                  modalTab === "recipes"
                    ? "bg-card text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <ChefHat className="h-3.5 w-3.5 text-primary" />
                Recettes
              </button>
            </div>

            {modalTab === "foods" ? (
              <FoodSearchPanel
                compact
                defaultDate={selectedDate}
                defaultMealType={modalMealType}
                customFoods={customFoods}
                onAddFood={addPlannedFood}
                onClose={() => setModalMealType(null)}
              />
            ) : (
              <div className="space-y-3">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <input
                    type="text"
                    value={recipeSearch}
                    onChange={(e) => setRecipeSearch(e.target.value)}
                    placeholder="Rechercher une recette (poulet, skyr, saumon, tofu...)"
                    className="w-full rounded-xl border border-border bg-background py-2 pl-9 pr-3 text-sm outline-none focus:border-primary"
                  />
                </div>

                <div className="max-h-[55vh] space-y-2 overflow-y-auto pr-1">
                  {savedRecipes
                    .filter((r) =>
                      r.name
                        .toLowerCase()
                        .includes(recipeSearch.trim().toLowerCase()),
                    )
                    .map((r) => {
                      const factor = 1 / Math.max(0.25, r.servings || 1);
                      const cal = Math.round(r.totalNutrition.calories * factor);
                      const prot = Math.round(r.totalNutrition.protein * factor);
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => {
                            addPlannedRecipe({
                              date: selectedDate,
                              mealType: modalMealType,
                              recipeId: r.id,
                              recipeName: r.name,
                              ingredients: r.ingredients.map((ing) => ({
                                food: ing.food,
                                quantityGrams: ing.quantityGrams * factor,
                              })),
                            });
                            notify(`Recette "${r.name}" ajoutée au plan !`);
                            setModalMealType(null);
                          }}
                          className="flex w-full items-center justify-between gap-3 rounded-xl border border-border bg-background p-3 text-left transition-colors hover:border-primary/40 hover:bg-muted/30"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-foreground">
                              {r.name}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              Ma recette • {r.ingredients.length} ingrédients
                            </p>
                          </div>
                          <span className="shrink-0 tabular-nums text-xs font-semibold text-primary">
                            {cal} kcal • P {prot}g
                          </span>
                        </button>
                      );
                    })}

                  {RECIPES_CATALOG.filter((r) => {
                    const q = recipeSearch.trim().toLowerCase();
                    if (!q) return r.mealType === modalMealType || true;
                    return (
                      r.name.toLowerCase().includes(q) ||
                      r.tags.some((t) => t.toLowerCase().includes(q))
                    );
                  })
                    .sort((a, b) =>
                      a.mealType === modalMealType && b.mealType !== modalMealType
                        ? -1
                        : b.mealType === modalMealType && a.mealType !== modalMealType
                          ? 1
                          : 0,
                    )
                    .slice(0, 24)
                    .map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => {
                          addPlannedRecipe({
                            date: selectedDate,
                            mealType: modalMealType,
                            recipeId: r.id,
                            recipeName: r.name,
                            ingredients: r.ingredients.map((ing) => ({
                              food: ing.food,
                              quantityGrams: ing.quantityGrams,
                            })),
                          });
                          notify(`Recette "${r.name}" ajoutée au plan !`);
                          setModalMealType(null);
                        }}
                        className="flex w-full items-center justify-between gap-3 rounded-xl border border-border bg-background p-3 text-left transition-colors hover:border-primary/40 hover:bg-muted/30"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-sm font-semibold text-foreground">
                              {r.name}
                            </span>
                            {r.mealType === modalMealType && (
                              <span className="shrink-0 rounded-full bg-emerald-500/12 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                                Conseillé
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground">
                            {r.ingredients.length} ingrédients • {r.prepMinutes} min
                          </p>
                        </div>
                        <span className="shrink-0 tabular-nums text-xs font-semibold text-primary">
                          {r.totalNutrition.calories} kcal • P{" "}
                          {r.totalNutrition.protein}g
                        </span>
                      </button>
                    ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
