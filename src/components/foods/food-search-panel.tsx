"use client";

import { useEffect, useMemo, useState } from "react";
import { readAccountItem } from "@/lib/account-storage";
import {
  Check,
  ChefHat,
  ChevronDown,
  ChevronUp,
  Globe,
  Heart,
  Leaf,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Utensils,
  Wand2,
  X,
} from "lucide-react";
import {
  MEAL_TYPES,
  formatLocalDateIso,
  type MealType,
} from "@/modules/diary";
import type { FoodItem, FoodSearchResponse } from "@/modules/foods";
import {
  NUTRIENT_CATALOG,
  getNutrientsByCategory,
  scaleNutrition,
} from "@/modules/nutrition";
import {
  RECIPES_CATALOG,
  recipeToFoodItem,
  useRecipes,
} from "@/modules/recipes";
import { cn } from "@/lib/utils";

type SourceFilter =
  | "all"
  | "favorites"
  | "ciqual"
  | "fastfood"
  | "openfoodfacts"
  | "custom";

const FAVORITES_STORAGE_KEY = "eatscanai.favorite-recipes.v1";

interface FoodSearchPanelProps {
  defaultDate?: string;
  defaultMealType?: MealType;
  customFoods: FoodItem[];
  onAddFood: (params: {
    date: string;
    mealType: MealType;
    food: FoodItem;
    quantityGrams: number;
  }) => void;
  onClose?: () => void;
  compact?: boolean;
  /** Masque le sélecteur de repas (ex: lors de la sélection d'ingrédients d'une recette) */
  hideMealSelector?: boolean;
  /** Libellé personnalisé du bouton de validation */
  actionLabel?: string;
  /** Exclut les plats pré-enregistrés (pour éviter les boucles dans le créateur de recette) */
  excludeRecipes?: boolean;
}

const SOURCE_LABELS: Record<Exclude<SourceFilter, "favorites">, string> = {
  all: "Tout",
  ciqual: "Aliments bruts",
  fastfood: "Fast-food & Resto",
  openfoodfacts: "Supermarché (OFF)",
  custom: "Mes plats & aliments",
};

export function FoodSearchPanel({
  defaultDate,
  defaultMealType = "lunch",
  customFoods,
  onAddFood,
  onClose,
  compact = false,
  hideMealSelector = false,
  actionLabel,
  excludeRecipes = false,
}: FoodSearchPanelProps) {
  const { recipeFoods } = useRecipes();
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>("all");
  const [apiResults, setApiResults] = useState<FoodItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [offStatus, setOffStatus] = useState<"ok" | "skipped" | "error">("skipped");

  useEffect(() => {
    const syncFavs = () => {
      try {
        const raw = readAccountItem(FAVORITES_STORAGE_KEY);
        if (!raw) {
          setFavoriteIds([]);
          return;
        }
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setFavoriteIds(parsed as string[]);
      } catch {
        setFavoriteIds([]);
      }
    };
    syncFavs();
    window.addEventListener("storage", syncFavs);
    window.addEventListener("eatscanai-favorites-updated", syncFavs);
    return () => {
      window.removeEventListener("storage", syncFavs);
      window.removeEventListener("eatscanai-favorites-updated", syncFavs);
    };
  }, []);

  const [selectedFood, setSelectedFood] = useState<FoodItem | null>(null);
  const [quantityGrams, setQuantityGrams] = useState<string>("100");
  const [mealType, setMealType] = useState<MealType>(defaultMealType);
  const [showFullNutrients, setShowFullNutrients] = useState(false);
  const [justAddedId, setJustAddedId] = useState<string | null>(null);
  const [aiEstimating, setAiEstimating] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  useEffect(() => {
    if (sourceFilter === "custom" || sourceFilter === "favorites") {
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams({
          q: query,
          source: sourceFilter,
          limit: "20",
        });
        const res = await fetch(`/api/foods/search?${params.toString()}`, {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error("Search failed");
        const data = (await res.json()) as FoodSearchResponse;
        setApiResults(data.results);
        setOffStatus(data.sources.openFoodFactsStatus);
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          setOffStatus("error");
        }
      } finally {
        setLoading(false);
      }
    }, query.trim().length > 0 ? 280 : 0);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, sourceFilter]);

  const isLoading =
    sourceFilter !== "custom" && sourceFilter !== "favorites" && loading;

  const favoriteRecipeFoods = useMemo(() => {
    if (excludeRecipes || favoriteIds.length === 0) return [];
    const favSet = new Set(favoriteIds);
    return RECIPES_CATALOG.filter((r) => favSet.has(r.id)).map((r) => ({
      ...recipeToFoodItem(r),
      id: `fav:${r.id}`,
      brand: "Plat favori",
    }));
  }, [excludeRecipes, favoriteIds]);

  const filteredFavorites = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return favoriteRecipeFoods;
    return favoriteRecipeFoods.filter((f) =>
      f.name.toLowerCase().includes(q),
    );
  }, [favoriteRecipeFoods, query]);

  const filteredCustomFoods = useMemo(() => {
    if (sourceFilter !== "all" && sourceFilter !== "custom") return [];
    const combinedPersonal = excludeRecipes
      ? customFoods
      : [...recipeFoods, ...customFoods];
    const q = query.trim().toLowerCase();
    if (!q) return combinedPersonal;
    return combinedPersonal.filter(
      (f) =>
        f.name.toLowerCase().includes(q) ||
        (f.brand ?? "").toLowerCase().includes(q),
    );
  }, [customFoods, recipeFoods, excludeRecipes, query, sourceFilter]);

  const displayedResults = useMemo(() => {
    if (sourceFilter === "favorites") return filteredFavorites;
    if (sourceFilter === "custom") return filteredCustomFoods;
    return [...filteredCustomFoods, ...apiResults];
  }, [filteredFavorites, filteredCustomFoods, apiResults, sourceFilter]);

  const parsedQty = Number.parseFloat(quantityGrams);
  const validQty = Number.isFinite(parsedQty) && parsedQty > 0 ? parsedQty : 0;

  const previewTotals = useMemo(() => {
    if (!selectedFood || validQty <= 0) return null;
    return scaleNutrition(selectedFood.nutritionPer100g, validQty);
  }, [selectedFood, validQty]);

  function handleSelectFood(food: FoodItem) {
    setSelectedFood(food);
    setQuantityGrams(String(food.defaultServingGrams));
    setShowFullNutrients(false);
  }

  function handleConfirmAdd() {
    if (!selectedFood || validQty <= 0) return;
    onAddFood({
      date: defaultDate || formatLocalDateIso(),
      mealType,
      food: selectedFood,
      quantityGrams: validQty,
    });
    setJustAddedId(selectedFood.id);
    setTimeout(() => setJustAddedId(null), 1600);
    if (onClose) {
      onClose();
    }
  }

  async function handleEstimateWithAi() {
    const trimmed = query.trim();
    if (trimmed.length < 2) return;
    setAiEstimating(true);
    setAiError(null);
    try {
      const res = await fetch("/api/foods/estimate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: trimmed }),
      });
      const data = (await res.json()) as {
        food?: FoodItem;
        error?: string;
        message?: string;
      };
      if (!res.ok || !data.food) {
        setAiError(data.message ?? data.error ?? "Impossible d'estimer cet aliment.");
        return;
      }
      setApiResults((prev) => [data.food!, ...prev]);
      handleSelectFood(data.food);
    } catch {
      setAiError("Erreur réseau lors de l'estimation IA.");
    } finally {
      setAiEstimating(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Barre de recherche */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            if (aiError) setAiError(null);
          }}
          placeholder="Tout ce qui se mange : poulet, Big Mac, kebab, Whopper, pizza, sushi, croissant, Nutella..."
          className="w-full rounded-xl border border-border bg-background py-2.5 pl-10 pr-10 text-sm outline-none transition-colors focus:border-primary"
          autoFocus={compact}
        />
        {isLoading && (
          <Loader2 className="absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" />
        )}
      </div>

      {/* Bouton Estimation IA universelle pour n'importe quel plat */}
      {query.trim().length >= 3 && (
        <div className="flex flex-col gap-2 rounded-xl border border-primary/20 bg-primary/5 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2 text-xs text-foreground">
            <Wand2 className="h-4 w-4 shrink-0 text-primary" />
            <span>
              Tu ne trouves pas exactement <strong>&laquo; {query.trim()} &raquo;</strong> ? Estime n&apos;importe quel plat ou fast-food avec l&apos;IA.
            </span>
          </div>
          <button
            type="button"
            disabled={aiEstimating}
            onClick={handleEstimateWithAi}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
          >
            {aiEstimating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            Estimer par IA
          </button>
        </div>
      )}

      {aiError && (
        <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-700 dark:text-amber-300">
          {aiError}
        </p>
      )}

      {/* Filtres de source */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {!excludeRecipes && (
            <button
              type="button"
              onClick={() => setSourceFilter("favorites")}
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium transition-colors",
                sourceFilter === "favorites"
                  ? "bg-rose-500 text-white"
                  : "bg-rose-500/10 text-rose-600 hover:bg-rose-500/20 dark:text-rose-400",
              )}
            >
              <Heart
                className={cn(
                  "h-3 w-3",
                  sourceFilter === "favorites" && "fill-current",
                )}
              />
              Favoris ({favoriteRecipeFoods.length})
            </button>
          )}
          {(
            Object.keys(SOURCE_LABELS) as Array<
              Exclude<SourceFilter, "favorites">
            >
          ).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setSourceFilter(key)}
              className={cn(
                "rounded-full px-3 py-1 text-xs font-medium transition-colors",
                sourceFilter === key
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground hover:text-foreground",
              )}
            >
              {SOURCE_LABELS[key]}
            </button>
          ))}
        </div>

        <span className="text-xs text-muted-foreground">
          {sourceFilter === "favorites"
            ? `${displayedResults.length} plat(s) favori(s)`
            : query.trim().length < 2 && sourceFilter !== "custom"
              ? "Tape 2+ lettres pour chercher aussi dans 3M+ produits Open Food Facts"
              : offStatus === "error"
                ? "Hors-ligne : catalogue Ciqual local affiché"
                : `${displayedResults.length} résultat(s)`}
        </span>
      </div>

      {/* Grille résultats + panneau de portion */}
      <div
        className={cn(
          "grid gap-4",
          selectedFood ? "lg:grid-cols-12" : "grid-cols-1",
        )}
      >
        {/* Liste des aliments */}
        <div
          className={cn(
            "space-y-2 overflow-y-auto pr-1",
            compact ? "max-h-[420px]" : "max-h-[560px]",
            selectedFood ? "lg:col-span-7" : "col-span-1",
          )}
        >
          {displayedResults.length === 0 && !isLoading ? (
            <div className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
              Aucun aliment trouvé pour &laquo; {query} &raquo;. Essaie un autre mot-clé ou crée un aliment personnalisé.
            </div>
          ) : (
            displayedResults.map((food) => {
              const isSelected = selectedFood?.id === food.id;
              const isAdded = justAddedId === food.id;
              return (
                <button
                  key={food.id}
                  type="button"
                  onClick={() => handleSelectFood(food)}
                  className={cn(
                    "flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-left transition-all",
                    isSelected
                      ? "border-primary bg-primary/5 ring-1 ring-primary/30"
                      : "border-border bg-card hover:border-primary/40 hover:bg-muted/40",
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-sm font-semibold text-foreground">
                        {food.name}
                      </span>
                      {food.source === "ciqual" && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                          <Leaf className="h-2.5 w-2.5" />
                          Ciqual
                        </span>
                      )}
                      {food.source === "fastfood" && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-orange-500/10 px-2 py-0.5 text-[10px] font-medium text-orange-700 dark:text-orange-400">
                          <Utensils className="h-2.5 w-2.5" />
                          Fast-food / Resto
                        </span>
                      )}
                      {food.source === "openfoodfacts" && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/10 px-2 py-0.5 text-[10px] font-medium text-sky-700 dark:text-sky-400">
                          <Globe className="h-2.5 w-2.5" />
                          OFF
                        </span>
                      )}
                      {food.source === "ai_estimated" && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-fuchsia-500/10 px-2 py-0.5 text-[10px] font-medium text-fuchsia-700 dark:text-fuchsia-400">
                          <Sparkles className="h-2.5 w-2.5" />
                          IA
                        </span>
                      )}
                      {food.source === "custom" &&
                        (food.id.startsWith("fav:") ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/10 px-2 py-0.5 text-[10px] font-medium text-rose-600 dark:text-rose-400">
                            <Heart className="h-2.5 w-2.5 fill-current" />
                            Favori
                          </span>
                        ) : food.id.startsWith("recipe:") ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300">
                            <ChefHat className="h-2.5 w-2.5" />
                            Plat maison
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-violet-500/10 px-2 py-0.5 text-[10px] font-medium text-violet-700 dark:text-violet-400">
                            <Sparkles className="h-2.5 w-2.5" />
                            Perso
                          </span>
                        ))}
                      {food.nutriScore && (
                        <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-bold uppercase text-foreground">
                          NS {food.nutriScore}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">
                      {food.brand ? `${food.brand} • ` : ""}
                      P {food.nutritionPer100g.protein ?? 0}g • G{" "}
                      {food.nutritionPer100g.carbs ?? 0}g • L{" "}
                      {food.nutritionPer100g.fat ?? 0}g (pour 100{food.baseUnit})
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <div className="text-right tabular-nums">
                      <p className="text-sm font-bold text-foreground">
                        {food.nutritionPer100g.calories ?? 0}
                      </p>
                      <p className="text-[10px] text-muted-foreground">
                        kcal / 100{food.baseUnit}
                      </p>
                    </div>
                    {isAdded ? (
                      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500 text-white">
                        <Check className="h-4 w-4" />
                      </span>
                    ) : (
                      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                        <Plus className="h-4 w-4" />
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Panneau de portion & aperçu nutritionnel */}
        {selectedFood && (
          <div className="space-y-4 rounded-2xl border border-primary/30 bg-card p-4 shadow-xs lg:col-span-5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-base font-bold leading-snug">
                  {selectedFood.name}
                </h3>
                <p className="text-xs text-muted-foreground">
                  {selectedFood.brand ?? "Aliment"} • {selectedFood.defaultServingLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedFood(null)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                aria-label="Fermer le détail"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Choix du repas */}
            {!hideMealSelector && (
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">
                  Ajouter au repas
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  {MEAL_TYPES.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setMealType(m.id)}
                      className={cn(
                        "rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors",
                        mealType === m.id
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border bg-background text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Quantité */}
            <div className="space-y-2">
              <label className="text-xs font-medium text-muted-foreground">
                Quantité ({selectedFood.baseUnit})
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  step={5}
                  value={quantityGrams}
                  onChange={(e) => setQuantityGrams(e.target.value)}
                  className="w-28 rounded-xl border border-border bg-background px-3 py-2 text-sm font-semibold tabular-nums outline-none focus:border-primary"
                />
                <span className="text-sm text-muted-foreground">
                  {selectedFood.baseUnit}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: `Portion (${selectedFood.defaultServingGrams}${selectedFood.baseUnit})`, val: selectedFood.defaultServingGrams },
                  { label: `50${selectedFood.baseUnit}`, val: 50 },
                  { label: `100${selectedFood.baseUnit}`, val: 100 },
                  { label: `150${selectedFood.baseUnit}`, val: 150 },
                  { label: `200${selectedFood.baseUnit}`, val: 200 },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setQuantityGrams(String(preset.val))}
                    className="rounded-lg bg-muted px-2.5 py-1 text-[11px] font-medium text-muted-foreground hover:bg-muted/80 hover:text-foreground"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Prévisualisation calculée */}
            {previewTotals && (
              <div className="space-y-3 rounded-xl bg-muted/60 p-3">
                <div className="grid grid-cols-4 gap-2 text-center tabular-nums">
                  <div>
                    <p className="text-base font-bold text-orange-600 dark:text-orange-400">
                      {previewTotals.calories}
                    </p>
                    <p className="text-[10px] text-muted-foreground">kcal</p>
                  </div>
                  <div>
                    <p className="text-base font-bold text-emerald-600 dark:text-emerald-400">
                      {previewTotals.protein}g
                    </p>
                    <p className="text-[10px] text-muted-foreground">Prot.</p>
                  </div>
                  <div>
                    <p className="text-base font-bold text-sky-600 dark:text-sky-400">
                      {previewTotals.carbs}g
                    </p>
                    <p className="text-[10px] text-muted-foreground">Gluc.</p>
                  </div>
                  <div>
                    <p className="text-base font-bold text-amber-600 dark:text-amber-400">
                      {previewTotals.fat}g
                    </p>
                    <p className="text-[10px] text-muted-foreground">Lip.</p>
                  </div>
                </div>

                <div className="flex flex-wrap justify-between gap-2 border-t border-border/60 pt-2 text-[11px] text-muted-foreground tabular-nums">
                  <span>Fibres : {previewTotals.fiber} g</span>
                  <span>Sucres : {previewTotals.sugars} g</span>
                  <span>Saturés : {previewTotals.saturatedFat} g</span>
                  <span>Sodium : {previewTotals.sodium} mg</span>
                </div>

                <button
                  type="button"
                  onClick={() => setShowFullNutrients((v) => !v)}
                  className="flex w-full items-center justify-center gap-1 text-xs font-medium text-primary hover:underline"
                >
                  {showFullNutrients ? (
                    <>
                      Masquer les vitamines & minéraux
                      <ChevronUp className="h-3.5 w-3.5" />
                    </>
                  ) : (
                    <>
                      Voir les 38 nutriments détaillés
                      <ChevronDown className="h-3.5 w-3.5" />
                    </>
                  )}
                </button>

                {showFullNutrients && (
                  <div className="max-h-44 space-y-1 overflow-y-auto border-t border-border/60 pt-2 text-xs tabular-nums">
                    {[
                      ...getNutrientsByCategory("fatty_acids"),
                      ...getNutrientsByCategory("mineral"),
                      ...getNutrientsByCategory("vitamin"),
                    ].map((meta) => {
                      const raw = selectedFood.nutritionPer100g[meta.key];
                      const val = previewTotals[meta.key];
                      return (
                        <div
                          key={meta.key}
                          className="flex items-center justify-between text-[11px]"
                        >
                          <span className="text-muted-foreground">
                            {NUTRIENT_CATALOG[meta.key].shortLabel}
                          </span>
                          <span className="font-medium text-foreground">
                            {raw === null ? "—" : `${val} ${meta.unit}`}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              disabled={validQty <= 0}
              onClick={handleConfirmAdd}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-xs transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              {actionLabel ??
                `Ajouter au ${MEAL_TYPES.find((m) => m.id === mealType)?.label.toLowerCase()}`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
