import { emptyFoodNutrition, type FoodNutritionPer100g } from "@/modules/nutrition";
import type { FoodItem } from "./types";

interface OffNutriments {
  "energy-kcal_100g"?: number;
  "energy-kcal"?: number;
  energy_100g?: number;
  proteins_100g?: number;
  carbohydrates_100g?: number;
  sugars_100g?: number;
  starch_100g?: number;
  fiber_100g?: number;
  fat_100g?: number;
  "saturated-fat_100g"?: number;
  "monounsaturated-fat_100g"?: number;
  "polyunsaturated-fat_100g"?: number;
  "omega-3-fat_100g"?: number;
  "omega-6-fat_100g"?: number;
  "trans-fat_100g"?: number;
  cholesterol_100g?: number;
  alcohol_100g?: number;
  sodium_100g?: number;
  salt_100g?: number;
  potassium_100g?: number;
  calcium_100g?: number;
  magnesium_100g?: number;
  iron_100g?: number;
  zinc_100g?: number;
  phosphorus_100g?: number;
  selenium_100g?: number;
  copper_100g?: number;
  manganese_100g?: number;
  iodine_100g?: number;
  "vitamin-a_100g"?: number;
  "vitamin-b1_100g"?: number;
  "vitamin-b2_100g"?: number;
  "vitamin-pp_100g"?: number;
  "pantothenic-acid_100g"?: number;
  "vitamin-b6_100g"?: number;
  "vitamin-b9_100g"?: number;
  "vitamin-b12_100g"?: number;
  "vitamin-c_100g"?: number;
  "vitamin-d_100g"?: number;
  "vitamin-e_100g"?: number;
  "vitamin-k_100g"?: number;
}

export interface OffRawProduct {
  code?: string;
  product_name?: string;
  product_name_fr?: string;
  brands?: string;
  categories?: string;
  serving_quantity?: number | string;
  serving_size?: string;
  image_front_small_url?: string;
  nutriscore_grade?: string;
  nutriments?: OffNutriments;
}

function num(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
    return value;
  }
  if (typeof value === "string") {
    const parsed = Number.parseFloat(value);
    if (Number.isFinite(parsed) && parsed >= 0) return parsed;
  }
  return null;
}

/**
 * Open Food Facts stocke la plupart des minéraux et vitamines en grammes pour 100g.
 * On convertit proprement en mg (x1000) ou µg (x1_000_000) selon notre référentiel.
 */
function gramsToMg(value: unknown): number | null {
  const g = num(value);
  return g === null ? null : Math.round(g * 1000 * 100) / 100;
}

function gramsToUg(value: unknown): number | null {
  const g = num(value);
  return g === null ? null : Math.round(g * 1_000_000 * 100) / 100;
}

export function mapOpenFoodFactsProduct(raw: OffRawProduct): FoodItem | null {
  const name = (raw.product_name_fr || raw.product_name || "").trim();
  if (!name) return null;

  const n = raw.nutriments ?? {};
  const calories =
    num(n["energy-kcal_100g"]) ??
    num(n["energy-kcal"]) ??
    (num(n.energy_100g) !== null ? Math.round((num(n.energy_100g) as number) / 4.184) : null);

  // Sodium : OFF fournit sodium_100g (en g) ou salt_100g (en g, 1g sel = 400mg sodium)
  const sodiumMg =
    gramsToMg(n.sodium_100g) ??
    (num(n.salt_100g) !== null
      ? Math.round((num(n.salt_100g) as number) * 400)
      : null);

  const nutritionPer100g: FoodNutritionPer100g = {
    ...emptyFoodNutrition(),
    calories,
    protein: num(n.proteins_100g),
    carbs: num(n.carbohydrates_100g),
    sugars: num(n.sugars_100g),
    starch: num(n.starch_100g),
    fiber: num(n.fiber_100g),
    fat: num(n.fat_100g),
    saturatedFat: num(n["saturated-fat_100g"]),
    monounsaturatedFat: num(n["monounsaturated-fat_100g"]),
    polyunsaturatedFat: num(n["polyunsaturated-fat_100g"]),
    omega3: num(n["omega-3-fat_100g"]),
    omega6: num(n["omega-6-fat_100g"]),
    transFat: num(n["trans-fat_100g"]),
    cholesterol: gramsToMg(n.cholesterol_100g),
    alcohol: num(n.alcohol_100g),
    sodium: sodiumMg,
    potassium: gramsToMg(n.potassium_100g),
    calcium: gramsToMg(n.calcium_100g),
    magnesium: gramsToMg(n.magnesium_100g),
    iron: gramsToMg(n.iron_100g),
    zinc: gramsToMg(n.zinc_100g),
    phosphorus: gramsToMg(n.phosphorus_100g),
    selenium: gramsToUg(n.selenium_100g),
    copper: gramsToMg(n.copper_100g),
    manganese: gramsToMg(n.manganese_100g),
    iodine: gramsToUg(n.iodine_100g),
    vitaminA: gramsToUg(n["vitamin-a_100g"]),
    vitaminB1: gramsToMg(n["vitamin-b1_100g"]),
    vitaminB2: gramsToMg(n["vitamin-b2_100g"]),
    vitaminB3: gramsToMg(n["vitamin-pp_100g"]),
    vitaminB5: gramsToMg(n["pantothenic-acid_100g"]),
    vitaminB6: gramsToMg(n["vitamin-b6_100g"]),
    vitaminB9: gramsToUg(n["vitamin-b9_100g"]),
    vitaminB12: gramsToUg(n["vitamin-b12_100g"]),
    vitaminC: gramsToMg(n["vitamin-c_100g"]),
    vitaminD: gramsToUg(n["vitamin-d_100g"]),
    vitaminE: gramsToMg(n["vitamin-e_100g"]),
    vitaminK: gramsToUg(n["vitamin-k_100g"]),
  };

  const servingQty = num(raw.serving_quantity);
  const defaultServingGrams =
    servingQty && servingQty >= 5 && servingQty <= 1500 ? servingQty : 100;
  const defaultServingLabel = raw.serving_size?.trim()
    ? raw.serving_size.trim()
    : `1 portion (${defaultServingGrams} g)`;

  const code = raw.code?.trim() || crypto.randomUUID();

  return {
    id: `off:${code}`,
    source: "openfoodfacts",
    externalId: code,
    barcode: raw.code?.trim() || null,
    name,
    brand: raw.brands?.split(",")[0]?.trim() || null,
    category: raw.categories?.split(",")[0]?.trim() || null,
    baseUnit: "g",
    defaultServingGrams,
    defaultServingLabel,
    imageUrl: raw.image_front_small_url || null,
    nutriScore: raw.nutriscore_grade?.toUpperCase() || null,
    nutritionPer100g,
  };
}

const OFF_FIELDS = [
  "code",
  "product_name",
  "product_name_fr",
  "brands",
  "categories",
  "serving_quantity",
  "serving_size",
  "image_front_small_url",
  "nutriscore_grade",
  "nutriments",
].join(",");

/**
 * Recherche en direct dans la base mondiale Open Food Facts (3M+ produits).
 */
export async function searchOpenFoodFacts(
  query: string,
  limit = 15,
): Promise<FoodItem[]> {
  const url = new URL("https://world.openfoodfacts.org/cgi/search.pl");
  url.searchParams.set("search_terms", query.trim());
  url.searchParams.set("search_simple", "1");
  url.searchParams.set("action", "process");
  url.searchParams.set("json", "1");
  url.searchParams.set("page_size", String(limit));
  url.searchParams.set("lc", "fr");
  url.searchParams.set("cc", "fr");
  url.searchParams.set("fields", OFF_FIELDS);

  const response = await fetch(url.toString(), {
    headers: {
      "User-Agent": "EatScanAI/0.1 (nutrition-tracker)",
    },
    signal: AbortSignal.timeout(6000),
    next: { revalidate: 3600 },
  });

  if (!response.ok) {
    throw new Error(`Open Food Facts HTTP ${response.status}`);
  }

  const data = (await response.json()) as { products?: OffRawProduct[] };
  const products = Array.isArray(data.products) ? data.products : [];

  return products
    .map(mapOpenFoodFactsProduct)
    .filter((item): item is FoodItem => item !== null && item.nutritionPer100g.calories !== null);
}

/**
 * Recherche exacte d'un produit par code-barres (EAN-13 / UPC) sur Open Food Facts.
 */
export async function fetchOpenFoodFactsByBarcode(
  barcode: string,
): Promise<FoodItem | null> {
  const cleanCode = barcode.replace(/\D/g, "");
  if (!cleanCode) return null;

  const url = `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(cleanCode)}.json?fields=${OFF_FIELDS}`;
  const response = await fetch(url, {
    headers: {
      "User-Agent": "EatScanAI/0.1 (nutrition-tracker)",
    },
    signal: AbortSignal.timeout(6000),
    next: { revalidate: 86400 },
  });

  if (!response.ok) {
    if (response.status === 404) return null;
    throw new Error(`Open Food Facts HTTP ${response.status}`);
  }

  const data = (await response.json()) as {
    status?: number;
    product?: OffRawProduct;
  };

  if (data.status !== 1 || !data.product) {
    return null;
  }

  return mapOpenFoodFactsProduct({ ...data.product, code: cleanCode });
}
