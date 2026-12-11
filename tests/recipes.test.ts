import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CIQUAL_CATALOG } from "@/modules/foods";
import {
  RECIPES_CATALOG,
  VERIFIED_RECIPE_PHOTO_IDS,
  buildSavedRecipe,
  getDailySuggestedRecipes,
  recipeToFoodItem,
  resolveFallbackRecipePhoto,
  runBasicRecipeSanityCheck,
  searchCatalogRecipes,
} from "@/modules/recipes";
import { EXTRA_CATALOG_SEEDS } from "@/modules/recipes/catalog-extra";
import {
  MAX_AI_RECIPE_PHOTO_BYTES,
  detectImageMimeFromBuffer,
  encodePendingPhotoJob,
  isPendingJobExpired,
  isReadyPhotoValue,
  parsePendingPhotoJob,
  parseRecipePhotoDataUrl,
} from "@/modules/recipes/photo-validation";
import { emptyNutritionTotals, scaleNutrition } from "@/modules/nutrition";

describe("Module Recipes — Plats pré-enregistrés & Propositions du jour", () => {
  it("calcule automatiquement les apports par portion et pour 100g et convertit en FoodItem", () => {
    const chicken = CIQUAL_CATALOG.find((f) => f.externalId === "36005")!;
    const rice = CIQUAL_CATALOG.find((f) => f.externalId === "9104")!;

    const recipe = buildSavedRecipe({
      name: "Bowl Poulet Riz",
      servings: 2,
      ingredients: [
        { id: "i1", food: chicken, quantityGrams: 300 },
        { id: "i2", food: rice, quantityGrams: 360 },
      ],
    });

    expect(recipe.rawWeightGrams).toBe(660);
    expect(recipe.effectiveWeightGrams).toBe(660);
    expect(recipe.totalNutrition.calories).toBe(963);

    const asFood = recipeToFoodItem(recipe);
    expect(asFood.id).toBe(`recipe:${recipe.id}`);
    expect(asFood.brand).toBe("Plat maison");
    expect(asFood.defaultServingGrams).toBe(330);

    const onePortion = scaleNutrition(
      asFood.nutritionPer100g,
      asFood.defaultServingGrams,
    );
    expect(onePortion.calories).toBe(482);
  });

  it("propose 4 repas différents chaque jour parmi 100+ recettes complètes et permet la recherche par ingrédient", () => {
    expect(RECIPES_CATALOG.length).toBeGreaterThanOrEqual(100);
    expect(new Set(RECIPES_CATALOG.map((r) => r.id)).size).toBe(
      RECIPES_CATALOG.length,
    );

    const extraById = new Map(EXTRA_CATALOG_SEEDS.map((s) => [s.id, s]));
    for (const recipe of RECIPES_CATALOG) {
      expect(recipe.ingredients.length).toBeGreaterThanOrEqual(2);
      expect(recipe.steps.length).toBeGreaterThanOrEqual(1);
      expect(recipe.totalNutrition.calories).toBeGreaterThan(50);

      const extraSeed = extraById.get(recipe.id);
      if (extraSeed) {
        expect(recipe.ingredients).toHaveLength(extraSeed.ingredients.length);
        expect(recipe.steps.length).toBeGreaterThanOrEqual(2);
      }
    }

    const day1 = getDailySuggestedRecipes("2026-12-07");
    const day2 = getDailySuggestedRecipes("2026-12-08");
    expect(day1).toHaveLength(4);
    expect(day1.map((r) => r.mealType)).toEqual([
      "breakfast",
      "lunch",
      "dinner",
      "snack",
    ]);
    // Fixe toute la journée, change automatiquement le lendemain
    expect(day1.map((r) => r.id)).toEqual(
      getDailySuggestedRecipes("2026-12-07").map((r) => r.id),
    );
    expect(day1.map((r) => r.id)).not.toEqual(day2.map((r) => r.id));

    // Différent pour chaque compte le même jour, tout en restant fixe pour ce compte
    const userA = getDailySuggestedRecipes("2026-12-07", [], "user-alpha");
    const userB = getDailySuggestedRecipes("2026-12-07", [], "user-beta");
    expect(userA.map((r) => r.id)).toEqual(
      getDailySuggestedRecipes("2026-12-07", [], "user-alpha").map((r) => r.id),
    );
    expect(userA.map((r) => r.id)).not.toEqual(userB.map((r) => r.id));

    const salmonResults = searchCatalogRecipes("saumon");
    expect(salmonResults.length).toBeGreaterThan(0);
    expect(searchCatalogRecipes("vegetarien", "lunch").length).toBeGreaterThan(0);
  });

  it("refuse les recettes publiques incohérentes (trop peu d'ingrédients ou calories absurdes)", () => {
    const empty = emptyNutritionTotals();
    const tooFew = runBasicRecipeSanityCheck({
      name: "Test",
      mealType: "lunch",
      servings: 1,
      ingredients: [{ name: "Sel", quantityGrams: 100 }],
      steps: [],
      perPortionNutrition: { ...empty, calories: 0 },
    });
    expect(tooFew?.approved).toBe(false);

    const valid = runBasicRecipeSanityCheck({
      name: "Bowl Poulet Avocat",
      mealType: "lunch",
      servings: 1,
      ingredients: [
        { name: "Poulet", quantityGrams: 150 },
        { name: "Riz", quantityGrams: 150 },
      ],
      steps: ["Cuire et servir"],
      perPortionNutrition: { ...empty, calories: 520, protein: 45 },
    });
    expect(valid).toBeNull();
  });

  it("associe une photo WebP locale existante à toutes les recettes du catalogue", () => {
    expect(VERIFIED_RECIPE_PHOTO_IDS).toHaveLength(45);

    for (const id of VERIFIED_RECIPE_PHOTO_IDS) {
      const filePath = path.join(
        process.cwd(),
        "public",
        "meals",
        "recipes",
        `${id}.webp`,
      );
      expect(existsSync(filePath)).toBe(true);
      const size = statSync(filePath).size;
      expect(size).toBeGreaterThanOrEqual(5 * 1024);
      expect(size).toBeLessThanOrEqual(150 * 1024);
    }

    for (const recipe of RECIPES_CATALOG) {
      expect(recipe.imageUrl.startsWith("/meals/recipes/")).toBe(true);
      expect(recipe.imageUrl.endsWith(".webp")).toBe(true);
      const filePath = path.join(
        process.cwd(),
        "public",
        recipe.imageUrl.replace(/^\/+/, ""),
      );
      expect(existsSync(filePath)).toBe(true);
    }
  });

  it("choisit une photo fallback cohérente pour les plats personnels et communautaires", () => {
    const samples: Array<{
      params: { name: string; ingredients?: string[]; mealType?: "breakfast" | "lunch" | "dinner" | "snack" };
      expectedFragment: string;
    }> = [
      {
        params: { name: "Pavé de saumon grillé", ingredients: ["Saumon", "Patate douce"], mealType: "dinner" },
        expectedFragment: "saumon",
      },
      {
        params: { name: "Pâtes bolognaise dinde tomate", ingredients: ["Pâtes complètes", "Tomate"], mealType: "dinner" },
        expectedFragment: "pates",
      },
      {
        params: { name: "Bowl poulet riz avocat", ingredients: ["Poulet", "Riz basmati", "Brocoli"], mealType: "lunch" },
        expectedFragment: "poulet-riz",
      },
      {
        params: { name: "Pancakes avoine protéinés", ingredients: ["Flocons d'avoine", "Banane"], mealType: "breakfast" },
        expectedFragment: "porridge",
      },
      {
        params: { name: "Curry pois chiches épinards", ingredients: ["Pois chiches", "Épinards"], mealType: "dinner" },
        expectedFragment: "pois-chiches",
      },
      {
        params: { name: "Pomme et amandes", ingredients: ["Pomme", "Amandes"], mealType: "snack" },
        expectedFragment: "pomme-amandes",
      },
      {
        params: { name: "Assiette surprise du chef", mealType: "breakfast" },
        expectedFragment: "porridge-skyr-banane",
      },
    ];

    for (const sample of samples) {
      const url = resolveFallbackRecipePhoto(sample.params);
      expect(url).toContain(sample.expectedFragment);
      const diskPath = path.join(process.cwd(), "public", url.replace(/^\/+/, ""));
      expect(existsSync(diskPath)).toBe(true);
    }
  });

  it("valide strictement les Data URLs de photos uploadées (magic bytes & taille max 350 Ko)", () => {
    const makePayload = (header: Buffer, totalLen = 128) => {
      const buf = Buffer.alloc(totalLen, 0x41);
      header.copy(buf, 0);
      return buf;
    };

    const webpHeader = Buffer.from("RIFF\x00\x00\x00\x00WEBP", "latin1");
    const webpUrl = `data:image/webp;base64,${makePayload(webpHeader).toString("base64")}`;
    expect(parseRecipePhotoDataUrl(webpUrl)?.mimeType).toBe("image/webp");

    const jpegUrl = `data:image/jpeg;base64,${makePayload(Buffer.from([0xff, 0xd8, 0xff, 0xe0])).toString("base64")}`;
    expect(parseRecipePhotoDataUrl(jpegUrl)?.mimeType).toBe("image/jpeg");

    const pngUrl = `data:image/png;base64,${makePayload(Buffer.from([0x89, 0x50, 0x4e, 0x47])).toString("base64")}`;
    expect(parseRecipePhotoDataUrl(pngUrl)?.mimeType).toBe("image/png");

    // Rejette SVG, magic bytes falsifiés, chaînes invalides et payload > 350 Ko
    expect(
      parseRecipePhotoDataUrl(
        `data:image/svg+xml;base64,${Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>".repeat(5)).toString("base64")}`,
      ),
    ).toBeNull();
    expect(
      parseRecipePhotoDataUrl(
        `data:image/png;base64,${Buffer.alloc(128, 0x42).toString("base64")}`,
      ),
    ).toBeNull();
    expect(parseRecipePhotoDataUrl("not-a-data-url")).toBeNull();
    expect(
      parseRecipePhotoDataUrl(
        `data:image/webp;base64,${makePayload(webpHeader, 360 * 1024).toString("base64")}`,
      ),
    ).toBeNull();

    // Autorise jusqu'à 2 Mo pour les images générées par l'IA et détecte les magic bytes
    const aiJpegBuf = makePayload(Buffer.from([0xff, 0xd8, 0xff, 0xe0]), 500 * 1024);
    expect(detectImageMimeFromBuffer(aiJpegBuf)).toBe("image/jpeg");
    const aiJpegUrl = `data:image/jpeg;base64,${aiJpegBuf.toString("base64")}`;
    expect(parseRecipePhotoDataUrl(aiJpegUrl)).toBeNull();
    expect(
      parseRecipePhotoDataUrl(aiJpegUrl, MAX_AI_RECIPE_PHOTO_BYTES)?.mimeType,
    ).toBe("image/jpeg");
  });

  it("sérialise et expire proprement les jobs de génération photo IA en file d'attente (24h)", () => {
    const now = Date.parse("2026-12-10T12:00:00.000Z");
    const encoded = encodePendingPhotoJob({
      name: "Mon très long plat équilibré au poulet mariné, patate douce rôtie et légumes verts de saison",
      ingredients: [
        "Blanc de poulet grillé",
        "Patate douce rôtie au four",
        "Brocoli vapeur croquant",
        "Avocat mûr",
        "Huile d'olive vierge extra",
        "Graines de sésame dorées",
        "Poivre noir du moulin",
      ],
      mealType: "lunch",
      attempts: 1,
      queuedAt: "2026-12-10T03:00:00.000Z",
      lastError: "CLOUDFLARE_NOT_CONFIGURED",
    });

    expect(encoded.startsWith("pending:")).toBe(true);
    expect(encoded.length).toBeLessThanOrEqual(480);
    expect(isReadyPhotoValue(encoded)).toBe(false);
    expect(isReadyPhotoValue("data:image/webp;base64,abc")).toBe(true);

    const parsed = parsePendingPhotoJob(encoded);
    expect(parsed).not.toBeNull();
    expect(parsed?.attempts).toBe(1);
    expect(parsed?.mealType).toBe("lunch");
    expect(parsed?.ingredients.length).toBeLessThanOrEqual(6);
    expect(isPendingJobExpired(parsed!, now)).toBe(false);

    // Expiré après >= 5 tentatives ou > 48h
    expect(
      isPendingJobExpired({ ...parsed!, attempts: 5 }, now),
    ).toBe(true);
    expect(
      isPendingJobExpired(
        { ...parsed!, queuedAt: "2026-12-08T00:00:00.000Z" },
        now,
      ),
    ).toBe(true);

    expect(parsePendingPhotoJob("data:image/jpeg;base64,abc")).toBeNull();
    expect(parsePendingPhotoJob("pending:not-json")).toBeNull();
  });
});
