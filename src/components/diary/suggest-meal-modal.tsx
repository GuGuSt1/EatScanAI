"use client";

import { useEffect, useState } from "react";
import { Check, Loader2, Plus, Sparkles, UtensilsCrossed, X } from "lucide-react";
import { MEAL_TYPES, type MealType } from "@/modules/diary";
import type { FoodItem } from "@/modules/foods";
import {
  RECIPES_CATALOG,
  buildSavedRecipe,
  recipeToFoodItem,
} from "@/modules/recipes";
import { useOnboardingProfile } from "@/modules/onboarding/use-onboarding-profile";

interface SuggestMealModalProps {
  selectedDate: string;
  initialMealType: MealType;
  remainingCalories: number;
  remainingProtein: number;
  remainingCarbs: number;
  remainingFat: number;
  onAddFood: (params: {
    date: string;
    mealType: MealType;
    food: FoodItem;
    quantityGrams: number;
  }) => void;
  onClose: () => void;
}

interface SuggestionItem {
  recipeId: string;
  scaleFactor: number;
  reason: string;
}

export function SuggestMealModal({
  selectedDate,
  initialMealType,
  remainingCalories,
  remainingProtein,
  remainingCarbs,
  remainingFat,
  onAddFood,
  onClose,
}: SuggestMealModalProps) {
  const { profile } = useOnboardingProfile();
  const [mealType, setMealType] = useState<MealType>(initialMealType);
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState<string>("");
  const [suggestions, setSuggestions] = useState<SuggestionItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [addedId, setAddedId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const res = await fetch("/api/ai/suggest-meal", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            remainingCalories,
            remainingProtein,
            remainingCarbs,
            remainingFat,
            mealType,
            dietaryPreferences: profile?.input.dietaryPreferences ?? [
              "omnivore",
            ],
          }),
        });
        const data = (await res.json()) as {
          error?: string;
          summary?: string;
          suggestions?: SuggestionItem[];
        };
        if (cancelled) return;
        if (!res.ok || !data.suggestions) {
          setError(data.error ?? "Impossible de générer des suggestions.");
          setSuggestions([]);
        } else {
          setSummary(data.summary ?? "");
          setSuggestions(data.suggestions);
        }
      } catch {
        if (!cancelled) {
          setError("Erreur réseau lors de la demande à l'IA.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [
    mealType,
    remainingCalories,
    remainingProtein,
    remainingCarbs,
    remainingFat,
    profile,
  ]);

  function handleSelectMealType(next: MealType) {
    if (next === mealType) return;
    setLoading(true);
    setError(null);
    setMealType(next);
  }

  function handleAddSuggestion(item: SuggestionItem) {
    const recipe = RECIPES_CATALOG.find((r) => r.id === item.recipeId);
    if (!recipe) return;

    const saved = buildSavedRecipe({
      id: recipe.id,
      name: recipe.name,
      description: recipe.description,
      imageUrl: recipe.imageUrl,
      servings: 1,
      ingredients: recipe.ingredients.map((ing, idx) => ({
        id: `${recipe.id}-${idx}`,
        food: ing.food,
        quantityGrams: ing.quantityGrams,
      })),
    });
    const food = recipeToFoodItem(saved);
    const scaledGrams = Math.max(
      20,
      Math.round(food.defaultServingGrams * item.scaleFactor),
    );

    onAddFood({
      date: selectedDate,
      mealType,
      food,
      quantityGrams: scaledGrams,
    });
    setAddedId(item.recipeId);
    window.setTimeout(() => {
      onClose();
    }, 650);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-border bg-card p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary">
              <Sparkles className="h-3.5 w-3.5" />
              Coach Repas IA
            </div>
            <h2 className="mt-1.5 text-lg font-bold">
              Que manger pour finir ma journée ?
            </h2>
            <p className="text-xs text-muted-foreground tabular-nums">
              Reste : {Math.max(0, Math.round(remainingCalories))} kcal • P{" "}
              {Math.max(0, Math.round(remainingProtein))}g • G{" "}
              {Math.max(0, Math.round(remainingCarbs))}g • L{" "}
              {Math.max(0, Math.round(remainingFat))}g
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label="Fermer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Sélecteur de créneau repas */}
        <div className="mb-4 flex flex-wrap gap-1.5">
          {MEAL_TYPES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => handleSelectMealType(m.id)}
              className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                mealType === m.id
                  ? "bg-primary text-primary-foreground"
                  : "border border-border bg-background text-muted-foreground hover:text-foreground"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="flex flex-col items-center justify-center gap-2 py-10 text-muted-foreground">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
            <p className="text-xs font-medium">
              Calcul des meilleures options selon tes macros restantes...
            </p>
          </div>
        ) : error ? (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-700 dark:text-rose-300">
            {error}
          </div>
        ) : (
          <div className="space-y-3">
            {summary && (
              <p className="rounded-xl bg-muted/50 px-3.5 py-2.5 text-xs text-foreground">
                {summary}
              </p>
            )}

            {suggestions.map((s) => {
              const recipe = RECIPES_CATALOG.find((r) => r.id === s.recipeId);
              if (!recipe) return null;

              const kcal = Math.round(
                recipe.totalNutrition.calories * s.scaleFactor,
              );
              const prot = Math.round(
                recipe.totalNutrition.protein * s.scaleFactor,
              );
              const carbs = Math.round(
                recipe.totalNutrition.carbs * s.scaleFactor,
              );
              const fat = Math.round(recipe.totalNutrition.fat * s.scaleFactor);
              const isAdded = addedId === s.recipeId;

              return (
                <div
                  key={s.recipeId}
                  className="rounded-2xl border border-border bg-background p-4 transition-colors hover:border-primary/40"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-3">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={recipe.imageUrl}
                        alt={recipe.name}
                        loading="lazy"
                        decoding="async"
                        className="h-14 w-20 shrink-0 rounded-xl bg-muted object-cover"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <UtensilsCrossed className="h-3.5 w-3.5 shrink-0 text-primary" />
                          <h3 className="truncate text-sm font-bold text-foreground">
                            {recipe.name}
                          </h3>
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {s.reason}
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-bold text-primary tabular-nums">
                      ×{s.scaleFactor.toFixed(2).replace(/\.00$/, "")}
                    </span>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3">
                    <div className="flex items-center gap-3 text-xs tabular-nums">
                      <span className="font-bold text-foreground">
                        {kcal} kcal
                      </span>
                      <span className="text-emerald-600 dark:text-emerald-400">
                        P {prot}g
                      </span>
                      <span className="text-sky-600 dark:text-sky-400">
                        G {carbs}g
                      </span>
                      <span className="text-amber-600 dark:text-amber-400">
                        L {fat}g
                      </span>
                    </div>

                    <button
                      type="button"
                      disabled={isAdded}
                      onClick={() => handleAddSuggestion(s)}
                      className="inline-flex items-center gap-1 rounded-xl bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground shadow-xs hover:opacity-90 disabled:opacity-70"
                    >
                      {isAdded ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          Ajouté !
                        </>
                      ) : (
                        <>
                          <Plus className="h-3.5 w-3.5" />
                          Ajouter au repas
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
