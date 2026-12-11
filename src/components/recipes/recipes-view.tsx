"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { readAccountItem, writeAccountItem } from "@/lib/account-storage";
import {
  AlertCircle,
  BookmarkCheck,
  BookmarkPlus,
  CalendarCheck2,
  CalendarClock,
  Camera,
  CheckCircle2,
  ChefHat,
  Clock,
  Globe,
  Heart,
  ImagePlus,
  Loader2,
  Pencil,
  Plus,
  Save,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  UtensilsCrossed,
  X,
} from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { FoodSearchPanel } from "@/components/foods/food-search-panel";
import { useSession } from "@/lib/auth-client";
import {
  MEAL_TYPES,
  formatLocalDateIso,
  useDiary,
  type MealType,
} from "@/modules/diary";
import { useWeeklyPlan } from "@/modules/planner";
import {
  computeRecipeNutritionPer100g,
  scaleNutrition,
  sumNutrition,
} from "@/modules/nutrition";
import {
  DEFAULT_MEAL_PHOTOS,
  RECIPES_CATALOG,
  getDailySuggestedRecipes,
  recipeToFoodItem,
  resolveFallbackRecipePhoto,
  searchCatalogRecipes,
  useRecipes,
  type CatalogRecipe,
  type RecipeIngredient,
  type SavedRecipe,
} from "@/modules/recipes";
import { compressRecipePhoto } from "@/modules/recipes/photo-client";
import { cn } from "@/lib/utils";

const MEAL_FILTER_OPTIONS: Array<{ id: MealType | "all"; label: string }> = [
  { id: "all", label: "Tous" },
  { id: "breakfast", label: "Petit-déj" },
  { id: "lunch", label: "Déjeuner" },
  { id: "dinner", label: "Dîner" },
  { id: "snack", label: "Collation" },
];

const TAG_FILTER_OPTIONS = [
  "all",
  "Riche en protéines",
  "Sèche",
  "Rapide",
  "Végétarien",
  "Végan",
  "Oméga-3",
  "Low-carb",
] as const;

const MEAL_BADGE_META: Record<
  MealType,
  { label: string; badgeClass: string }
> = {
  breakfast: {
    label: "Petit-déj",
    badgeClass: "bg-amber-500/90 text-white",
  },
  lunch: {
    label: "Déjeuner",
    badgeClass: "bg-emerald-600/90 text-white",
  },
  dinner: {
    label: "Dîner",
    badgeClass: "bg-indigo-600/90 text-white",
  },
  snack: {
    label: "Collation",
    badgeClass: "bg-rose-500/90 text-white",
  },
};

const FAVORITES_STORAGE_KEY = "eatscanai.favorite-recipes.v1";

export function RecipesView() {
  const { recipes, saveRecipe, deleteRecipe } = useRecipes();
  const { customFoods, addFoodToMeal, todayIso, suggestedMeal } = useDiary();
  const { addPlannedRecipe } = useWeeklyPlan();
  const { data: session } = useSession();
  const userId = session?.user?.id ?? null;
  const isLoggedIn = Boolean(userId);

  // Recettes publiées par la communauté (chargées depuis PostgreSQL)
  const [communityRecipes, setCommunityRecipes] = useState<CatalogRecipe[]>([]);

  // Favoris & photo optionnelle du créateur de plat
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);

  // Recherche & filtres
  const [searchQuery, setSearchQuery] = useState("");
  const [mealFilter, setMealFilter] = useState<MealType | "all" | "favorites">(
    "all",
  );
  const [tagFilter, setTagFilter] = useState<string>("all");
  const [showAllCatalog, setShowAllCatalog] = useState(false);
  const [detailRecipe, setDetailRecipe] = useState<CatalogRecipe | null>(null);

  // État du créateur / éditeur de plat
  const [builderOpen, setBuilderOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [servings, setServings] = useState("1");
  const [cookedWeight, setCookedWeight] = useState("");
  const [ingredients, setIngredients] = useState<RecipeIngredient[]>([]);
  const [ingredientPickerOpen, setIngredientPickerOpen] = useState(false);
  const [recipePhotoUrl, setRecipePhotoUrl] = useState<string | null>(null);
  const [photoProcessing, setPhotoProcessing] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  // Options de publication communautaire + vérification IA
  const [makePublic, setMakePublic] = useState(false);
  const [publicMealType, setPublicMealType] = useState<MealType>("lunch");
  const [publicPrepMinutes, setPublicPrepMinutes] = useState("15");
  const [publicStepsText, setPublicStepsText] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [publishFeedback, setPublishFeedback] = useState<{
    type: "error" | "rejected";
    message: string;
    score?: number;
  } | null>(null);

  // Modale rapide d'ajout d'un plat enregistré au Journal
  const [addingRecipe, setAddingRecipe] = useState<SavedRecipe | null>(null);
  const [addMealType, setAddMealType] = useState<MealType>("lunch");
  const [addPortions, setAddPortions] = useState("1");

  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    const syncLocal = () => {
      try {
        const rawFavs = readAccountItem(FAVORITES_STORAGE_KEY);
        if (!rawFavs) {
          setFavoriteIds([]);
          return;
        }
        const parsed = JSON.parse(rawFavs);
        setFavoriteIds(Array.isArray(parsed) ? (parsed as string[]) : []);
      } catch {
        setFavoriteIds([]);
      }
    };
    syncLocal();
    window.addEventListener("storage", syncLocal);
    window.addEventListener("eatscanai-favorites-updated", syncLocal);
    return () => {
      window.removeEventListener("storage", syncLocal);
      window.removeEventListener("eatscanai-favorites-updated", syncLocal);
    };
  }, []);

  function notify(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 2800);
  }

  function toggleFavorite(recipeId: string, recipeName: string) {
    setFavoriteIds((prev) => {
      const exists = prev.includes(recipeId);
      const next = exists
        ? prev.filter((id) => id !== recipeId)
        : [recipeId, ...prev];
      try {
        writeAccountItem(FAVORITES_STORAGE_KEY, JSON.stringify(next));
        window.dispatchEvent(new Event("eatscanai-favorites-updated"));
      } catch {
        // Ignore quota
      }
      notify(
        exists
          ? `"${recipeName}" retiré de tes favoris.`
          : `"${recipeName}" ajouté à tes favoris ❤️`,
      );
      return next;
    });
  }

  const loadCommunityRecipes = useCallback(async () => {
    try {
      const res = await fetch("/api/recipes/community");
      if (!res.ok) return;
      const data = (await res.json()) as { recipes?: CatalogRecipe[] };
      if (Array.isArray(data.recipes)) {
        setCommunityRecipes(data.recipes);
      }
    } catch {
      // Ignore network errors
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function fetchInitial() {
      try {
        const res = await fetch("/api/recipes/community");
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { recipes?: CatalogRecipe[] };
        if (!cancelled && Array.isArray(data.recipes)) {
          setCommunityRecipes(data.recipes);
        }
      } catch {
        // Ignore network errors
      }
    }
    void fetchInitial();
    return () => {
      cancelled = true;
    };
  }, []);

  // Propositions automatiques du jour (différentes par compte, catalogue + communauté)
  const dailySuggestions = useMemo(
    () =>
      getDailySuggestedRecipes(
        todayIso || "2026-12-07",
        communityRecipes,
        userId,
      ),
    [todayIso, communityRecipes, userId],
  );

  // Bloque totalement le scroll et les interactions derrière la popup Recette + touche Échap
  useEffect(() => {
    if (!detailRecipe) return;
    const previousOverflow = document.body.style.overflow;
    const previousTouchAction = document.body.style.touchAction;
    document.body.style.overflow = "hidden";
    document.body.style.touchAction = "none";

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDetailRecipe(null);
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.body.style.touchAction = previousTouchAction;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [detailRecipe]);

  const dailyMenuTotals = useMemo(
    () => sumNutrition(dailySuggestions.map((r) => r.totalNutrition)),
    [dailySuggestions],
  );

  // Filtrage de mes plats enregistrés
  const filteredMyRecipes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return recipes;
    return recipes.filter((r) => {
      const ingText = r.ingredients.map((i) => i.food.name).join(" ");
      return `${r.name} ${r.description ?? ""} ${ingText}`
        .toLowerCase()
        .includes(q);
    });
  }, [recipes, searchQuery]);

  // Recherche dans les recettes (catalogue + communauté + filtre Favoris)
  const filteredCatalogRecipes = useMemo(() => {
    const base = searchCatalogRecipes(
      searchQuery,
      mealFilter === "favorites" ? "all" : mealFilter,
      tagFilter,
      communityRecipes,
    );
    if (mealFilter === "favorites") {
      return base.filter((r) => favoriteIds.includes(r.id));
    }
    return base;
  }, [searchQuery, mealFilter, tagFilter, favoriteIds, communityRecipes]);

  const visibleCatalogRecipes = showAllCatalog
    ? filteredCatalogRecipes
    : filteredCatalogRecipes.slice(0, 12);

  function openNewBuilder() {
    setEditingId(undefined);
    setName("");
    setDescription("");
    setServings("1");
    setCookedWeight("");
    setIngredients([]);
    setRecipePhotoUrl(null);
    setPhotoError(null);
    setMakePublic(false);
    setPublicMealType("lunch");
    setPublicPrepMinutes("15");
    setPublicStepsText("");
    setPublishFeedback(null);
    setBuilderOpen(true);
  }

  function openEditBuilder(recipe: SavedRecipe) {
    setEditingId(recipe.id);
    setName(recipe.name);
    setDescription(recipe.description ?? "");
    setServings(String(recipe.servings));
    setCookedWeight(
      recipe.cookedWeightGrams ? String(recipe.cookedWeightGrams) : "",
    );
    setIngredients(recipe.ingredients);
    setRecipePhotoUrl(recipe.imageUrl ?? null);
    setPhotoError(null);
    setMakePublic(false);
    setPublishFeedback(null);
    setBuilderOpen(true);
  }

  async function handleSelectRecipePhoto(
    e: React.ChangeEvent<HTMLInputElement>,
  ) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setPhotoError(null);
    setPhotoProcessing(true);
    try {
      const { dataUrl } = await compressRecipePhoto(file);
      setRecipePhotoUrl(dataUrl);
    } catch (err) {
      setPhotoError(
        err instanceof Error
          ? err.message
          : "Impossible de préparer cette photo.",
      );
    } finally {
      setPhotoProcessing(false);
    }
  }

  async function persistPersonalPhoto(
    recipeId: string,
    photo: string | null,
  ): Promise<string | null> {
    if (!photo) return null;
    if (!isLoggedIn || !photo.startsWith("data:image/")) {
      return photo;
    }

    try {
      const res = await fetch("/api/recipes/photo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipeId,
          photoDataUrl: photo,
        }),
      });
      if (!res.ok) return photo;
      const data = (await res.json()) as { imageUrl?: string };
      return data.imageUrl ?? photo;
    } catch {
      return photo;
    }
  }

  const savedRecipeNames = useMemo(
    () => new Set(recipes.map((r) => r.name.trim().toLowerCase())),
    [recipes],
  );

  function handleSaveCatalogToMyRecipes(recipe: CatalogRecipe) {
    const normalizedName = recipe.name.trim().toLowerCase();
    const existing = recipes.find(
      (r) => r.name.trim().toLowerCase() === normalizedName,
    );
    if (existing) {
      deleteRecipe(existing.id);
      notify(`"${recipe.name}" retiré de Mes plats.`);
      return;
    }
    saveRecipe({
      name: recipe.name,
      description: recipe.description,
      imageUrl: recipe.imageUrl,
      servings: recipe.servings,
      ingredients: recipe.ingredients.map((ing) => ({
        ...ing,
        id: crypto.randomUUID(),
      })),
    });
    notify(`"${recipe.name}" enregistré dans Mes plats !`);
  }

  function handleQuickAddCatalogToDiary(recipe: CatalogRecipe) {
    const foodItem = recipeToFoodItem(recipe);
    addFoodToMeal({
      date: todayIso || formatLocalDateIso(),
      mealType: recipe.mealType,
      food: foodItem,
      quantityGrams: foodItem.defaultServingGrams,
    });
    notify(
      `"${recipe.name}" ajouté au ${MEAL_BADGE_META[recipe.mealType].label.toLowerCase()} d'aujourd'hui !`,
    );
  }

  const parsedServings = Math.max(0.25, Number.parseFloat(servings) || 1);
  const parsedCooked = Number.parseFloat(cookedWeight);
  const validCooked =
    Number.isFinite(parsedCooked) && parsedCooked > 0 ? parsedCooked : undefined;

  const livePreview = useMemo(
    () =>
      computeRecipeNutritionPer100g(
        ingredients.map((ing) => ({
          nutritionPer100g: ing.food.nutritionPer100g,
          quantityGrams: ing.quantityGrams,
        })),
        validCooked,
      ),
    [ingredients, validCooked],
  );

  const perPortionPreview = useMemo(() => {
    if (livePreview.effectiveWeightGrams <= 0) return null;
    const portionGrams = livePreview.effectiveWeightGrams / parsedServings;
    return {
      grams: Math.round(portionGrams),
      totals: scaleNutrition(livePreview.per100g, portionGrams),
    };
  }, [livePreview, parsedServings]);

  async function handleSaveRecipe(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || ingredients.length === 0) return;

    setPublishFeedback(null);
    const targetRecipeId = editingId ?? crypto.randomUUID();

    // Si l'utilisateur veut publier publiquement -> vérification IA obligatoire avant publication finale
    if (makePublic && isLoggedIn) {
      setPublishing(true);
      try {
        const steps = publicStepsText
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean);

        const res = await fetch("/api/recipes/publish", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: name.trim(),
            description: description.trim() || undefined,
            mealType: publicMealType,
            prepMinutes: Math.max(
              1,
              Number.parseInt(publicPrepMinutes, 10) || 15,
            ),
            servings: parsedServings,
            cookedWeightGrams: validCooked ?? null,
            steps,
            photoDataUrl: recipePhotoUrl?.startsWith("data:image/")
              ? recipePhotoUrl
              : undefined,
            ingredients,
          }),
        });

        const data = (await res.json()) as {
          approved?: boolean;
          review?: { score: number; reason: string };
          photoUrl?: string | null;
          photoStatus?: "ready" | "pending";
          error?: string;
        };

        if (res.status === 422 && data.approved === false && data.review) {
          setPublishFeedback({
            type: "rejected",
            message: data.review.reason,
            score: data.review.score,
          });
          return;
        }

        if (!res.ok) {
          setPublishFeedback({
            type: "error",
            message:
              data.error ?? "Impossible de publier cette recette pour le moment.",
          });
          return;
        }

        const finalImageUrl =
          data.photoUrl ??
          (await persistPersonalPhoto(targetRecipeId, recipePhotoUrl));

        // Validé par l'IA et publié ! On l'enregistre aussi dans Mes plats
        const saved = saveRecipe({
          id: targetRecipeId,
          name,
          description,
          imageUrl: finalImageUrl,
          servings: parsedServings,
          cookedWeightGrams: validCooked ?? null,
          ingredients,
        });
        await loadCommunityRecipes();
        setBuilderOpen(false);
        notify(
          data.photoStatus === "pending"
            ? `Recette "${saved.name}" validée (${data.review?.score ?? 8}/10) ! Photo IA en file d'attente : publication publique sous 24h.`
            : `Recette "${saved.name}" validée par l'IA (${data.review?.score ?? 8}/10) et publiée dans la communauté !`,
        );
        return;
      } catch {
        setPublishFeedback({
          type: "error",
          message: "Erreur réseau lors de la vérification IA.",
        });
        return;
      } finally {
        setPublishing(false);
      }
    }

    const finalImageUrl = await persistPersonalPhoto(
      targetRecipeId,
      recipePhotoUrl,
    );

    const saved = saveRecipe({
      id: targetRecipeId,
      name,
      description,
      imageUrl: finalImageUrl,
      servings: parsedServings,
      cookedWeightGrams: validCooked ?? null,
      ingredients,
    });

    if (!recipePhotoUrl && isLoggedIn) {
      void fetch("/api/recipes/photo/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipeId: targetRecipeId,
          name: saved.name,
          ingredients: saved.ingredients.map((i) => i.food.name),
        }),
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((gen: { status?: string; imageUrl?: string } | null) => {
          if (gen?.imageUrl) {
            saveRecipe({
              id: saved.id,
              name: saved.name,
              description: saved.description,
              imageUrl: gen.imageUrl,
              servings: saved.servings,
              cookedWeightGrams: saved.cookedWeightGrams ?? null,
              ingredients: saved.ingredients,
            });
          }
        })
        .catch(() => {
          // Non bloquant
        });
    }

    setBuilderOpen(false);
    notify(
      editingId
        ? `Plat "${saved.name}" mis à jour !`
        : `Plat "${saved.name}" enregistré et disponible partout !`,
    );
  }

  function handleConfirmAddRecipeToDiary() {
    if (!addingRecipe) return;
    const portionCount = Math.max(0.25, Number.parseFloat(addPortions) || 1);
    const foodItem = recipeToFoodItem(addingRecipe);
    const totalGrams = Math.round(foodItem.defaultServingGrams * portionCount);

    addFoodToMeal({
      date: todayIso || formatLocalDateIso(),
      mealType: addMealType,
      food: foodItem,
      quantityGrams: totalGrams,
    });

    notify(
      `Ajouté au journal : ${portionCount} portion(s) de "${addingRecipe.name}" (${totalGrams} g).`,
    );
    setAddingRecipe(null);
  }

  /**
   * Carte éditoriale avec photo culinaire pour les "Idées du jour".
   */
  function renderDailyHeroCard(recipe: CatalogRecipe) {
    const cardKey = `daily:${recipe.id}`;
    const isFav = favoriteIds.includes(recipe.id);
    const isSaved = savedRecipeNames.has(recipe.name.trim().toLowerCase());
    const badge = MEAL_BADGE_META[recipe.mealType];

    return (
      <article
        key={cardKey}
        className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-xs transition-all hover:border-primary/40 hover:shadow-md"
      >
        {/* Bandeau Photo culinaire */}
        <div className="relative h-44 w-full overflow-hidden bg-muted">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={recipe.imageUrl}
            alt={recipe.name}
            onError={(e) => {
              if (!e.currentTarget.dataset.fallback) {
                e.currentTarget.dataset.fallback = "1";
                e.currentTarget.src = DEFAULT_MEAL_PHOTOS[recipe.mealType];
              }
            }}
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-black/10" />

          {/* Badges supérieurs */}
          <div className="absolute inset-x-3 top-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <span
                className={cn(
                  "rounded-full px-2.5 py-0.5 text-[11px] font-semibold shadow-xs backdrop-blur-xs",
                  badge.badgeClass,
                )}
              >
                {badge.label}
              </span>
              {recipe.isCommunity && (
                <span className="inline-flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur-xs">
                  <Globe className="h-2.5 w-2.5" />
                  {recipe.authorName ?? "Communauté"}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <span className="inline-flex items-center gap-1 rounded-full bg-black/55 px-2.5 py-0.5 text-[11px] font-medium text-white backdrop-blur-xs">
                <Clock className="h-3 w-3" />
                {recipe.prepMinutes} min
              </span>
              <button
                type="button"
                onClick={() => toggleFavorite(recipe.id, recipe.name)}
                aria-label={
                  isFav ? "Retirer des favoris" : "Ajouter aux favoris"
                }
                title={isFav ? "Retirer des favoris" : "Ajouter aux favoris"}
                className={cn(
                  "inline-flex h-7 w-7 items-center justify-center rounded-full shadow-xs backdrop-blur-xs transition-transform hover:scale-105",
                  isFav
                    ? "bg-rose-500 text-white"
                    : "bg-white/90 text-slate-700 hover:bg-white",
                )}
              >
                <Heart
                  className={cn("h-3.5 w-3.5", isFav && "fill-current")}
                />
              </button>
            </div>
          </div>

          {/* Titre & Calories en surimpression lisible */}
          <div className="absolute inset-x-3 bottom-3 flex items-end justify-between gap-2">
            <h3 className="line-clamp-2 text-base font-bold leading-snug text-white drop-shadow-xs">
              {recipe.name}
            </h3>
            <span className="shrink-0 rounded-lg bg-white/95 px-2 py-0.5 tabular-nums text-xs font-extrabold text-slate-900 shadow-xs">
              {recipe.totalNutrition.calories} kcal
            </span>
          </div>
        </div>

        {/* Corps épuré */}
        <div className="flex flex-1 flex-col justify-between gap-3 p-4">
          <div className="space-y-2.5">
            <p className="line-clamp-2 text-xs text-muted-foreground">
              {recipe.description}
            </p>

            {/* Ligne macros sobre avec pastilles colorées */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs tabular-nums">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                Prot. {recipe.totalNutrition.protein}g
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium">
                <span className="h-2 w-2 rounded-full bg-sky-500" />
                Gluc. {recipe.totalNutrition.carbs}g
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium">
                <span className="h-2 w-2 rounded-full bg-amber-500" />
                Lip. {recipe.totalNutrition.fat}g
              </span>
            </div>
          </div>

          {/* Barre d'actions compacte */}
          <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-3">
            <button
              type="button"
              onClick={() => setDetailRecipe(recipe)}
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <ChefHat className="h-3.5 w-3.5 text-primary" />
              Recette
            </button>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleSaveCatalogToMyRecipes(recipe)}
                className={cn(
                  "inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors",
                  isSaved
                    ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                    : "border-border bg-background text-foreground hover:bg-muted",
                )}
              >
                {isSaved ? (
                  <>
                    <BookmarkCheck className="h-3.5 w-3.5" />
                    Enregistré
                  </>
                ) : (
                  <>
                    <BookmarkPlus className="h-3.5 w-3.5" />
                    Enregistrer
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => handleQuickAddCatalogToDiary(recipe)}
                className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-90"
              >
                <Plus className="h-3.5 w-3.5" />
                Journal
              </button>
            </div>
          </div>
        </div>
      </article>
    );
  }

  /**
   * Carte compacte pour la bibliothèque complète (44 recettes).
   */
  function renderCatalogCard(recipe: CatalogRecipe) {
    const cardKey = `catalog:${recipe.id}`;
    const isFav = favoriteIds.includes(recipe.id);
    const isSaved = savedRecipeNames.has(recipe.name.trim().toLowerCase());
    const badge = MEAL_BADGE_META[recipe.mealType];

    return (
      <Card
        key={cardKey}
        className="group flex flex-col justify-between overflow-hidden transition-all hover:border-primary/40 hover:shadow-sm"
      >
        <div>
          <div className="relative h-32 w-full overflow-hidden bg-muted">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={recipe.imageUrl}
              alt={recipe.name}
              loading="lazy"
              decoding="async"
              onError={(e) => {
                if (!e.currentTarget.dataset.fallback) {
                  e.currentTarget.dataset.fallback = "1";
                  e.currentTarget.src = DEFAULT_MEAL_PHOTOS[recipe.mealType];
                }
              }}
              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/10 to-black/15" />

            <div className="absolute inset-x-2.5 top-2.5 flex items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1">
                <span
                  className={cn(
                    "inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold shadow-xs backdrop-blur-xs",
                    badge.badgeClass,
                  )}
                >
                  {badge.label}
                </span>
                {recipe.isCommunity && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur-xs">
                    <Globe className="h-2.5 w-2.5" />
                    par {recipe.authorName ?? "Communauté"}
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => toggleFavorite(recipe.id, recipe.name)}
                aria-label={
                  isFav ? "Retirer des favoris" : "Ajouter aux favoris"
                }
                title={isFav ? "Retirer des favoris" : "Ajouter aux favoris"}
                className={cn(
                  "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full shadow-xs backdrop-blur-xs transition-transform hover:scale-105",
                  isFav
                    ? "bg-rose-500 text-white"
                    : "bg-white/90 text-slate-700 hover:bg-white",
                )}
              >
                <Heart
                  className={cn("h-3 w-3", isFav && "fill-current")}
                />
              </button>
            </div>

            <span className="absolute bottom-2 right-2.5 inline-flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur-xs">
              <Clock className="h-2.5 w-2.5" />
              {recipe.prepMinutes} min
            </span>
          </div>

          <CardHeader className="pb-2 pt-3.5">
            <CardTitle className="text-sm leading-snug">
              {recipe.name}
            </CardTitle>
            <CardDescription className="line-clamp-2 text-xs">
              {recipe.description}
            </CardDescription>
          </CardHeader>
        </div>

        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted/50 px-3 py-2 text-xs tabular-nums">
            <strong className="text-orange-600 dark:text-orange-400">
              {recipe.totalNutrition.calories} kcal
            </strong>
            <span className="text-muted-foreground">
              P {recipe.totalNutrition.protein}g • G{" "}
              {recipe.totalNutrition.carbs}g • L {recipe.totalNutrition.fat}g
            </span>
          </div>

          <div className="flex flex-wrap gap-1">
            {recipe.tags.map((tag) => (
              <span
                key={tag}
                className="rounded-md bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground"
              >
                {tag}
              </span>
            ))}
          </div>

          <div className="flex items-center justify-between gap-1.5 pt-1">
            <button
              type="button"
              onClick={() => setDetailRecipe(recipe)}
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <ChefHat className="h-3.5 w-3.5 text-primary" />
              Recette
            </button>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleSaveCatalogToMyRecipes(recipe)}
                aria-label={
                  isSaved
                    ? "Déjà enregistré dans Mes plats"
                    : "Enregistrer dans Mes plats"
                }
                title={
                  isSaved
                    ? "Enregistré dans Mes plats"
                    : "Enregistrer dans Mes plats"
                }
                className={cn(
                  "inline-flex h-7 w-7 items-center justify-center rounded-lg border transition-colors",
                  isSaved
                    ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                    : "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                {isSaved ? (
                  <BookmarkCheck className="h-3.5 w-3.5" />
                ) : (
                  <BookmarkPlus className="h-3.5 w-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => handleQuickAddCatalogToDiary(recipe)}
                className="inline-flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-90"
              >
                <Plus className="h-3.5 w-3.5" />
                Journal
              </button>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-7">
      {/* En-tête */}
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight">
            Recettes &amp; menu du jour
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {RECIPES_CATALOG.length} idées de repas équilibrés, un menu visuel renouvelé chaque jour et tes propres plats pré-enregistrés.
          </p>
        </div>

        <button
          type="button"
          onClick={openNewBuilder}
          className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground shadow-xs transition-opacity hover:opacity-90"
        >
          <Plus className="h-3.5 w-3.5" />
          Créer un plat
        </button>
      </div>

      {toast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm font-medium text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* Créateur / Éditeur de plat */}
      {builderOpen && (
        <Card className="border-primary/30">
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>
                {editingId ? "Modifier le plat" : "Nouveau plat pré-enregistré"}
              </CardTitle>
              <CardDescription>
                Ajoute chaque ingrédient avec son poids : le calcul des 38 nutriments (par portion et pour 100g) est automatique.
              </CardDescription>
            </div>
            <button
              type="button"
              onClick={() => setBuilderOpen(false)}
              className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </CardHeader>

          <CardContent>
            <form onSubmit={handleSaveRecipe} className="space-y-5">
              <div className="grid gap-3 sm:grid-cols-4">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium">
                    Nom du plat *
                  </label>
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ex: Bowl Poulet Riz Avocat"
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">
                    Nombre de portions
                  </label>
                  <input
                    type="number"
                    min={0.5}
                    step={0.5}
                    value={servings}
                    onChange={(e) => setServings(e.target.value)}
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm tabular-nums outline-none focus:border-primary"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">
                    Poids cuit final (g, opt.)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={cookedWeight}
                    onChange={(e) => setCookedWeight(e.target.value)}
                    placeholder={`Auto (${livePreview.rawWeightGrams}g)`}
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm tabular-nums outline-none focus:border-primary"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Notes / Préparation (optionnel)
                </label>
                <input
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Ex: Cuisson poêle 10 min, sauce soja légère..."
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
                />
              </div>

              {/* Photo du plat (optionnel) */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="block text-xs font-medium text-muted-foreground">
                    Photo du plat (optionnel)
                  </label>
                  <span className="text-[11px] text-muted-foreground">
                    Sinon une photo IA est générée automatiquement (sous 24h max en publication publique)
                  </span>
                </div>

                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleSelectRecipePhoto}
                  className="hidden"
                />

                {recipePhotoUrl ? (
                  <div className="overflow-hidden rounded-xl border border-border bg-muted/30">
                    <div className="relative h-40 w-full overflow-hidden bg-muted">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={recipePhotoUrl}
                        alt={name || "Aperçu du plat"}
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2 px-3 py-2">
                      <span className="text-[11px] text-muted-foreground">
                        Photo compressée 16:9 prête
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={photoProcessing}
                          onClick={() => photoInputRef.current?.click()}
                          className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50"
                        >
                          <Camera className="h-3 w-3" />
                          Changer
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRecipePhotoUrl(null);
                            setPhotoError(null);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-xs font-medium text-rose-600 hover:bg-rose-500/10"
                        >
                          <Trash2 className="h-3 w-3" />
                          Retirer
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={photoProcessing}
                    onClick={() => photoInputRef.current?.click()}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-background px-4 py-3 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/50 hover:bg-muted/40 hover:text-foreground disabled:opacity-50"
                  >
                    {photoProcessing ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin text-primary" />
                        Compression WebP en cours...
                      </>
                    ) : (
                      <>
                        <ImagePlus className="h-4 w-4 text-primary" />
                        Ajouter une photo du plat
                      </>
                    )}
                  </button>
                )}

                {photoError && (
                  <p className="text-xs text-rose-600 dark:text-rose-400">
                    {photoError}
                  </p>
                )}
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold">
                    Ingrédients ({ingredients.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => setIngredientPickerOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/20"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Ajouter un aliment
                  </button>
                </div>

                {ingredients.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
                    Aucun ingrédient encore. Clique sur{" "}
                    <strong>+ Ajouter un aliment</strong> pour composer ton plat.
                  </div>
                ) : (
                  <ul className="space-y-2">
                    {ingredients.map((ing) => {
                      const scaled = scaleNutrition(
                        ing.food.nutritionPer100g,
                        ing.quantityGrams,
                      );
                      return (
                        <li
                          key={ing.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background p-2.5"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium">
                              {ing.food.name}
                            </p>
                            <p className="tabular-nums text-xs text-muted-foreground">
                              {scaled.calories} kcal • P {scaled.protein}g • G{" "}
                              {scaled.carbs}g • L {scaled.fat}g
                            </p>
                          </div>

                          <div className="flex items-center gap-2">
                            <input
                              type="number"
                              min={1}
                              step={5}
                              value={ing.quantityGrams}
                              onChange={(e) => {
                                const val = Number.parseFloat(e.target.value);
                                if (!Number.isFinite(val) || val <= 0) return;
                                setIngredients((prev) =>
                                  prev.map((item) =>
                                    item.id === ing.id
                                      ? { ...item, quantityGrams: val }
                                      : item,
                                  ),
                                );
                              }}
                              className="w-20 rounded-lg border border-border bg-card px-2 py-1 text-right text-sm font-semibold tabular-nums outline-none focus:border-primary"
                            />
                            <span className="text-xs text-muted-foreground">
                              {ing.food.baseUnit}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setIngredients((prev) =>
                                  prev.filter((item) => item.id !== ing.id),
                                )
                              }
                              className="rounded-lg p-1.5 text-muted-foreground hover:bg-rose-500/10 hover:text-rose-600"
                              aria-label={`Retirer ${ing.food.name}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              {perPortionPreview && (
                <div className="grid gap-3 rounded-2xl bg-muted/50 p-4 sm:grid-cols-2">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-primary">
                      Par portion ({perPortionPreview.grams} g)
                    </p>
                    <p className="mt-1 tabular-nums text-xl font-extrabold">
                      {perPortionPreview.totals.calories} kcal
                    </p>
                    <p className="tabular-nums text-xs text-muted-foreground">
                      P {perPortionPreview.totals.protein}g • G{" "}
                      {perPortionPreview.totals.carbs}g • L{" "}
                      {perPortionPreview.totals.fat}g • Fibres{" "}
                      {perPortionPreview.totals.fiber}g
                    </p>
                  </div>
                  <div className="border-t border-border/60 pt-2 sm:border-l sm:border-t-0 sm:pl-4 sm:pt-0">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Plat entier ({livePreview.effectiveWeightGrams} g) • Pour 100 g
                    </p>
                    <p className="mt-1 tabular-nums text-sm font-semibold">
                      Total : {livePreview.totalNutrition.calories} kcal
                    </p>
                    <p className="tabular-nums text-xs text-muted-foreground">
                      100g : {livePreview.per100g.calories} kcal • P{" "}
                      {livePreview.per100g.protein}g • G{" "}
                      {livePreview.per100g.carbs}g • L{" "}
                      {livePreview.per100g.fat}g
                    </p>
                  </div>
                </div>
              )}

              {/* Option Publication communautaire avec vérification IA */}
              <div className="space-y-3 rounded-2xl border border-border bg-muted/30 p-4">
                {isLoggedIn ? (
                  <>
                    <label className="flex cursor-pointer items-start gap-3">
                      <input
                        type="checkbox"
                        checked={makePublic}
                        onChange={(e) => {
                          setMakePublic(e.target.checked);
                          setPublishFeedback(null);
                        }}
                        className="mt-0.5 h-4 w-4 rounded accent-emerald-600"
                      />
                      <div className="text-xs">
                        <p className="flex items-center gap-1.5 font-semibold text-foreground">
                          <Globe className="h-3.5 w-3.5 text-primary" />
                          Publier cette recette dans la communauté
                        </p>
                        <p className="mt-0.5 text-muted-foreground">
                          Elle sera vérifiée par notre IA avant publication et pourra être sélectionnée dans les <strong>Idées de repas du jour</strong>.
                        </p>
                      </div>
                    </label>

                    {makePublic && (
                      <div className="space-y-3 border-t border-border/60 pt-3">
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div>
                            <label className="mb-1 block text-xs font-medium text-muted-foreground">
                              Moment du repas
                            </label>
                            <select
                              value={publicMealType}
                              onChange={(e) =>
                                setPublicMealType(e.target.value as MealType)
                              }
                              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs font-medium outline-none focus:border-primary"
                            >
                              {MEAL_TYPES.map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.label}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="mb-1 block text-xs font-medium text-muted-foreground">
                              Temps de préparation (min)
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={240}
                              value={publicPrepMinutes}
                              onChange={(e) =>
                                setPublicPrepMinutes(e.target.value)
                              }
                              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs font-semibold tabular-nums outline-none focus:border-primary"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="mb-1 block text-xs font-medium text-muted-foreground">
                            Étapes de préparation (1 étape par ligne, recommandé)
                          </label>
                          <textarea
                            rows={3}
                            value={publicStepsText}
                            onChange={(e) => setPublicStepsText(e.target.value)}
                            placeholder={"1. Saisis le poulet à la poêle 6 min\n2. Cuis le riz basmati\n3. Assemble le tout avec les épices"}
                            className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs outline-none focus:border-primary"
                          />
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5">
                      <Globe className="h-3.5 w-3.5 text-primary" />
                      Connecte-toi pour pouvoir publier tes recettes dans la communauté et les Idées du jour.
                    </span>
                    <Link
                      href="/login"
                      className="font-semibold text-primary hover:underline"
                    >
                      Se connecter
                    </Link>
                  </div>
                )}

                {publishFeedback && (
                  <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <div>
                      <p className="font-semibold">
                        {publishFeedback.type === "rejected"
                          ? `Publication refusée par l'IA${publishFeedback.score ? ` (${publishFeedback.score}/10)` : ""}`
                          : "Erreur de publication"}
                      </p>
                      <p className="mt-0.5">{publishFeedback.message}</p>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setBuilderOpen(false)}
                  className="rounded-lg border border-border px-3.5 py-2 text-xs font-medium text-muted-foreground hover:bg-muted"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={
                    publishing ||
                    photoProcessing ||
                    !name.trim() ||
                    ingredients.length === 0
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
                >
                  {publishing ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Vérification IA en cours...
                    </>
                  ) : makePublic && isLoggedIn ? (
                    <>
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Vérifier par l&apos;IA &amp; Publier
                    </>
                  ) : (
                    <>
                      <Save className="h-3.5 w-3.5" />
                      Enregistrer le plat
                    </>
                  )}
                </button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* SECTION 1 : MENU DU JOUR VISUEL & AÉRÉ */}
      <section className="space-y-4 rounded-3xl border border-border/80 bg-card/50 p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-primary" />
              <h2 className="text-base font-bold">
                Idées de repas proposées aujourd&apos;hui
              </h2>
            </div>
            <p className="mt-0.5 tabular-nums text-xs text-muted-foreground">
              Total du menu :{" "}
              <strong className="text-foreground">
                {dailyMenuTotals.calories} kcal
              </strong>{" "}
              • Prot. {dailyMenuTotals.protein}g • Gluc.{" "}
              {dailyMenuTotals.carbs}g • Lip. {dailyMenuTotals.fat}g
            </p>
          </div>

          <span className="inline-flex shrink-0 items-center gap-1.5 self-start whitespace-nowrap rounded-full bg-muted px-3 py-1 text-[11px] font-medium text-muted-foreground sm:self-auto">
            <CalendarClock className="h-3.5 w-3.5 text-primary" />
            Renouvelé demain
          </span>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {dailySuggestions.map((recipe) => renderDailyHeroCard(recipe))}
        </div>
      </section>

      {/* SECTION 2 : RECHERCHE & BIBLIOTHÈQUE (44 RECETTES + MES PLATS) */}
      <section className="space-y-4">
        <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold">
                Rechercher une recette à refaire
              </h2>
              <p className="text-xs text-muted-foreground">
                Explore {RECIPES_CATALOG.length} recettes équilibrées par nom, ingrédient ou objectif.
              </p>
            </div>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setShowAllCatalog(false);
              }}
              placeholder="Ex : poulet, saumon, avocat, skyr, lentilles, pancakes, omelette, wok..."
              className="w-full rounded-xl border border-border bg-background py-2 pl-10 pr-4 text-sm outline-none focus:border-primary"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {MEAL_FILTER_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setMealFilter(opt.id);
                  setShowAllCatalog(false);
                }}
                className={cn(
                  "rounded-full px-3 py-1 text-xs font-medium transition-colors",
                  mealFilter === opt.id
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground hover:text-foreground",
                )}
              >
                {opt.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setMealFilter("favorites");
                setShowAllCatalog(false);
              }}
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium transition-colors",
                mealFilter === "favorites"
                  ? "bg-rose-500 text-white"
                  : "bg-rose-500/10 text-rose-600 hover:bg-rose-500/20 dark:text-rose-400",
              )}
            >
              <Heart
                className={cn(
                  "h-3 w-3",
                  mealFilter === "favorites" && "fill-current",
                )}
              />
              Favoris ({favoriteIds.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-2.5">
            {TAG_FILTER_OPTIONS.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => {
                  setTagFilter(tag);
                  setShowAllCatalog(false);
                }}
                className={cn(
                  "rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors",
                  tagFilter === tag
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border bg-background text-muted-foreground hover:text-foreground",
                )}
              >
                {tag === "all" ? "Tous les styles" : tag}
              </button>
            ))}
          </div>
        </div>

        {/* Mes plats pré-enregistrés */}
        {recipes.length > 0 && (
          <div className="space-y-3">
            <h3 className="flex items-center gap-2 text-sm font-bold text-foreground">
              <ChefHat className="h-4 w-4 text-amber-500" />
              Mes plats pré-enregistrés ({filteredMyRecipes.length})
            </h3>

            {filteredMyRecipes.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Aucun de tes plats enregistrés ne correspond à &laquo; {searchQuery} &raquo;.
              </p>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {filteredMyRecipes.map((recipe) => {
                  const portionGrams = Math.round(
                    recipe.effectiveWeightGrams /
                      Math.max(0.25, recipe.servings),
                  );
                  const perPortion = scaleNutrition(
                    recipe.per100g,
                    portionGrams,
                  );
                  const fallbackPhoto = resolveFallbackRecipePhoto({
                    name: recipe.name,
                    ingredients: recipe.ingredients.map((i) => i.food.name),
                  });
                  const myPhotoSrc = recipe.imageUrl || fallbackPhoto;

                  return (
                    <Card
                      key={recipe.id}
                      className="flex flex-col justify-between overflow-hidden"
                    >
                      <div>
                        <div className="relative h-28 w-full overflow-hidden bg-muted">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={myPhotoSrc}
                            alt={recipe.name}
                            loading="lazy"
                            decoding="async"
                            onError={(e) => {
                              if (!e.currentTarget.dataset.fallback) {
                                e.currentTarget.dataset.fallback = "1";
                                e.currentTarget.src = fallbackPhoto;
                              }
                            }}
                            className="h-full w-full object-cover"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent" />
                        </div>

                        <CardHeader className="pb-2 pt-3.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <CardTitle className="flex items-center gap-2 text-sm">
                                <UtensilsCrossed className="h-4 w-4 shrink-0 text-primary" />
                                <span className="truncate">{recipe.name}</span>
                              </CardTitle>
                              <CardDescription className="text-xs">
                                {recipe.servings} portion(s) • 1 portion ={" "}
                                {portionGrams} g
                              </CardDescription>
                            </div>
                            <div className="flex shrink-0 items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditBuilder(recipe)}
                                className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                                title="Modifier ce plat"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteRecipe(recipe.id)}
                                className="rounded-lg p-1.5 text-muted-foreground hover:bg-rose-500/10 hover:text-rose-600"
                                title="Supprimer ce plat"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        </CardHeader>
                      </div>

                      <CardContent className="space-y-3">
                        <div className="flex items-center justify-between rounded-xl bg-muted/50 px-3 py-2 text-xs tabular-nums">
                          <strong className="text-orange-600 dark:text-orange-400">
                            {perPortion.calories} kcal
                          </strong>
                          <span className="text-muted-foreground">
                            P {perPortion.protein}g • G {perPortion.carbs}g • L{" "}
                            {perPortion.fat}g
                          </span>
                        </div>

                        <div className="space-y-1 text-xs text-muted-foreground">
                          {recipe.ingredients.map((ing) => (
                            <div
                              key={ing.id}
                              className="flex items-center justify-between"
                            >
                              <span className="truncate pr-2">
                                {ing.food.name}
                              </span>
                              <span className="shrink-0 tabular-nums font-medium text-foreground">
                                {ing.quantityGrams} {ing.food.baseUnit}
                              </span>
                            </div>
                          ))}
                        </div>

                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              const targetDate = todayIso || formatLocalDateIso();
                              const factor = 1 / Math.max(0.25, recipe.servings || 1);
                              addPlannedRecipe({
                                date: targetDate,
                                mealType: suggestedMeal.mealType,
                                recipeId: recipe.id,
                                recipeName: recipe.name,
                                ingredients: recipe.ingredients.map((ing) => ({
                                  food: ing.food,
                                  quantityGrams: ing.quantityGrams * factor,
                                })),
                              });
                              notify(
                                `"${recipe.name}" planifiée pour aujourd'hui !`,
                              );
                            }}
                            className="inline-flex items-center justify-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
                            title="Ajouter au planning d'aujourd'hui"
                          >
                            <CalendarCheck2 className="h-3.5 w-3.5 text-primary" />
                            Planifier
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setAddingRecipe(recipe);
                              setAddPortions("1");
                            }}
                            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/20"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            Ajouter au Journal
                          </button>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Catalogue complet de 44 recettes */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-foreground">
              Bibliothèque de recettes ({filteredCatalogRecipes.length})
            </h3>
          </div>

          {filteredCatalogRecipes.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
              Aucune recette trouvée avec ces filtres. Essaie un autre mot-clé ou crée ton propre plat !
            </div>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {visibleCatalogRecipes.map((recipe) =>
                  renderCatalogCard(recipe),
                )}
              </div>

              {filteredCatalogRecipes.length > 12 && (
                <div className="flex justify-center pt-2">
                  <button
                    type="button"
                    onClick={() => setShowAllCatalog((v) => !v)}
                    className="rounded-xl border border-border bg-card px-4 py-2 text-xs font-semibold text-foreground hover:bg-muted"
                  >
                    {showAllCatalog
                      ? "Afficher moins"
                      : `Voir toutes les ${filteredCatalogRecipes.length} recettes`}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </section>

      {/* Modale de sélection d'ingrédients pour le plat */}
      {ingredientPickerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          onClick={() => setIngredientPickerOpen(false)}
        >
          <div
            className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-border bg-card p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold">
                  Choisir un ingrédient pour ton plat
                </h2>
                <p className="text-xs text-muted-foreground">
                  Recherche dans Ciqual, Fast-food, Supermarché ou Estimation IA.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIngredientPickerOpen(false)}
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <FoodSearchPanel
              compact
              hideMealSelector
              excludeRecipes
              actionLabel="Ajouter cet ingrédient au plat"
              customFoods={customFoods}
              onAddFood={({ food, quantityGrams }) => {
                setIngredients((prev) => [
                  ...prev,
                  {
                    id: crypto.randomUUID(),
                    food,
                    quantityGrams,
                  },
                ]);
                setIngredientPickerOpen(false);
              }}
            />
          </div>
        </div>
      )}

      {/* Modale rapide d'ajout d'un plat au Journal */}
      {addingRecipe && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          onClick={() => setAddingRecipe(null)}
        >
          <div
            className="w-full max-w-md space-y-4 rounded-2xl border border-border bg-card p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold">{addingRecipe.name}</h3>
                <p className="text-xs text-muted-foreground">
                  Choisis le repas et le nombre de portions consommées.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAddingRecipe(null)}
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {MEAL_TYPES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setAddMealType(m.id)}
                  className={cn(
                    "rounded-xl border px-3 py-2 text-xs font-medium",
                    addMealType === m.id
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border bg-background text-muted-foreground",
                  )}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="space-y-2">
              <label className="text-xs font-medium text-muted-foreground">
                Nombre de portions
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0.25}
                  step={0.25}
                  value={addPortions}
                  onChange={(e) => setAddPortions(e.target.value)}
                  className="w-24 rounded-xl border border-border bg-background px-3 py-2 text-sm font-bold tabular-nums outline-none focus:border-primary"
                />
                {["0.5", "1", "1.5", "2"].map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setAddPortions(p)}
                    className="rounded-lg bg-muted px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
                  >
                    {p}x
                  </button>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setAddingRecipe(null)}
                className="rounded-lg border border-border px-3.5 py-2 text-xs font-medium text-muted-foreground hover:bg-muted"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={handleConfirmAddRecipeToDiary}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90"
              >
                <Plus className="h-3.5 w-3.5" />
                Ajouter au Journal
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Popup détail complet d'une recette (portail body bloquant toute interaction arrière) */}
      {detailRecipe && typeof document !== "undefined" && (() => {
        const badge = MEAL_BADGE_META[detailRecipe.mealType];
        const isFav = favoriteIds.includes(detailRecipe.id);
        const isSaved = savedRecipeNames.has(
          detailRecipe.name.trim().toLowerCase(),
        );

        return createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={detailRecipe.name}
            className="fixed inset-0 z-[120] flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs overscroll-contain touch-none"
            onClick={(e) => {
              e.stopPropagation();
              setDetailRecipe(null);
            }}
          >
            <div
              className="max-h-[90vh] w-full max-w-xl overflow-y-auto overscroll-contain touch-auto rounded-2xl border border-border bg-card shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Photo en-tête */}
              <div className="relative h-52 w-full overflow-hidden bg-muted sm:h-60">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={detailRecipe.imageUrl}
                  alt={detailRecipe.name}
                  onError={(e) => {
                    if (!e.currentTarget.dataset.fallback) {
                      e.currentTarget.dataset.fallback = "1";
                      e.currentTarget.src =
                        DEFAULT_MEAL_PHOTOS[detailRecipe.mealType];
                    }
                  }}
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-black/15" />

                <div className="absolute inset-x-4 top-4 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={cn(
                        "rounded-full px-2.5 py-0.5 text-xs font-semibold shadow-xs",
                        badge.badgeClass,
                      )}
                    >
                      {badge.label}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-black/55 px-2.5 py-0.5 text-xs font-medium text-white backdrop-blur-xs">
                      <Clock className="h-3 w-3" />
                      {detailRecipe.prepMinutes} min
                    </span>
                    {detailRecipe.isCommunity && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-black/55 px-2.5 py-0.5 text-xs font-medium text-white backdrop-blur-xs">
                        <Globe className="h-3 w-3" />
                        {detailRecipe.authorName ?? "Communauté"}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        toggleFavorite(detailRecipe.id, detailRecipe.name)
                      }
                      aria-label={
                        isFav ? "Retirer des favoris" : "Ajouter aux favoris"
                      }
                      className={cn(
                        "inline-flex h-8 w-8 items-center justify-center rounded-full shadow-xs backdrop-blur-xs transition-transform hover:scale-105",
                        isFav
                          ? "bg-rose-500 text-white"
                          : "bg-white/90 text-slate-700 hover:bg-white",
                      )}
                    >
                      <Heart
                        className={cn("h-4 w-4", isFav && "fill-current")}
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDetailRecipe(null)}
                      aria-label="Fermer"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-xs hover:bg-black/75"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="absolute inset-x-4 bottom-4 flex items-end justify-between gap-3">
                  <h2 className="text-xl font-bold leading-tight text-white drop-shadow-xs">
                    {detailRecipe.name}
                  </h2>
                  <span className="shrink-0 rounded-xl bg-white/95 px-2.5 py-1 tabular-nums text-xs font-extrabold text-slate-900 shadow-xs">
                    {detailRecipe.totalNutrition.calories} kcal
                  </span>
                </div>
              </div>

              {/* Corps de la popup */}
              <div className="space-y-5 p-5">
                {detailRecipe.description && (
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    {detailRecipe.description}
                  </p>
                )}

                {/* Synthèse macros */}
                <div className="grid grid-cols-4 gap-2 rounded-xl border border-border bg-muted/40 p-3 text-center tabular-nums">
                  <div>
                    <p className="text-[11px] text-muted-foreground">Protéines</p>
                    <p className="text-sm font-bold text-emerald-600 dark:text-emerald-400">
                      {detailRecipe.totalNutrition.protein} g
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-muted-foreground">Glucides</p>
                    <p className="text-sm font-bold text-sky-600 dark:text-sky-400">
                      {detailRecipe.totalNutrition.carbs} g
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-muted-foreground">Lipides</p>
                    <p className="text-sm font-bold text-amber-600 dark:text-amber-400">
                      {detailRecipe.totalNutrition.fat} g
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-muted-foreground">Fibres</p>
                    <p className="text-sm font-bold text-foreground">
                      {detailRecipe.totalNutrition.fiber} g
                    </p>
                  </div>
                </div>

                {detailRecipe.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {detailRecipe.tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-medium text-primary"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}

                {/* Ingrédients */}
                <div className="space-y-2">
                  <h3 className="text-sm font-bold text-foreground">
                    Ingrédients ({detailRecipe.ingredients.length})
                  </h3>
                  <ul className="divide-y divide-border/70 rounded-xl border border-border bg-background px-3.5 py-1">
                    {detailRecipe.ingredients.map((ing) => (
                      <li
                        key={ing.id}
                        className="flex items-center justify-between gap-3 py-2 text-xs"
                      >
                        <span className="text-foreground">{ing.food.name}</span>
                        <span className="shrink-0 tabular-nums font-semibold text-primary">
                          {ing.quantityGrams} {ing.food.baseUnit}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Étapes de préparation */}
                {detailRecipe.steps.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-sm font-bold text-foreground">
                      Préparation
                    </h3>
                    <ol className="space-y-2">
                      {detailRecipe.steps.map((step, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-2.5 rounded-xl bg-muted/40 p-3 text-xs leading-relaxed text-foreground"
                        >
                          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground">
                            {idx + 1}
                          </span>
                          <span>{step}</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}

                {/* Actions */}
                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
                  <button
                    type="button"
                    onClick={() => handleSaveCatalogToMyRecipes(detailRecipe)}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors",
                      isSaved
                        ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                        : "border-border bg-background text-foreground hover:bg-muted",
                    )}
                  >
                    {isSaved ? (
                      <>
                        <BookmarkCheck className="h-4 w-4" />
                        Enregistré
                      </>
                    ) : (
                      <>
                        <BookmarkPlus className="h-4 w-4" />
                        Enregistrer
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const targetDate = todayIso || formatLocalDateIso();
                      addPlannedRecipe({
                        date: targetDate,
                        mealType: detailRecipe.mealType,
                        recipeId: detailRecipe.id,
                        recipeName: detailRecipe.name,
                        ingredients: detailRecipe.ingredients.map((ing) => ({
                          food: ing.food,
                          quantityGrams: ing.quantityGrams,
                        })),
                      });
                      notify(
                        `"${detailRecipe.name}" planifiée pour le ${MEAL_TYPES.find((m) => m.id === detailRecipe.mealType)?.label.toLowerCase() ?? "repas"} !`,
                      );
                      setDetailRecipe(null);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-primary/30 bg-primary/10 px-3.5 py-2 text-xs font-semibold text-primary hover:bg-primary/20"
                  >
                    <CalendarCheck2 className="h-4 w-4" />
                    Planifier aujourd&apos;hui
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleQuickAddCatalogToDiary(detailRecipe);
                      setDetailRecipe(null);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground shadow-xs hover:opacity-90"
                  >
                    <Plus className="h-4 w-4" />
                    Ajouter au Journal
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body,
        );
      })()}
    </div>
  );
}
