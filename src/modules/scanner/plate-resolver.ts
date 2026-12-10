import { createHash } from "node:crypto";
import {
  searchCiqualCatalog,
  searchFastFoodCatalog,
  searchSupermarketCatalog,
  type FoodItem,
} from "@/modules/foods";
import {
  emptyFoodNutrition,
  type FoodNutritionPer100g,
} from "@/modules/nutrition";
import type {
  PlateNutritionSource,
  PlateScanMode,
  PlateScanResponse,
} from "./types";

const NOISE_WORDS = new Set([
  "grille",
  "grillee",
  "grilles",
  "grillees",
  "cuit",
  "cuite",
  "cuits",
  "cuites",
  "vapeur",
  "poele",
  "poelee",
  "poeles",
  "poelees",
  "roti",
  "rotie",
  "rotis",
  "roties",
  "frais",
  "fraiche",
  "fraiches",
  "tranche",
  "tranches",
  "morceau",
  "morceaux",
  "portion",
  "portions",
  "maison",
  "nature",
  "sauce",
  "cru",
  "crue",
  "crus",
  "crues",
  "rape",
  "rapee",
  "rapes",
  "rapees",
  "aux",
  "avec",
  "sans",
  "de",
  "du",
  "des",
  "la",
  "le",
  "les",
  "au",
  "en",
  "et",
]);

const FASTFOOD_KEYWORDS = new Set([
  "burger",
  "cheeseburger",
  "big",
  "mac",
  "mcchicken",
  "mcwrap",
  "mcflurry",
  "nugget",
  "nuggets",
  "whopper",
  "steakhouse",
  "tenders",
  "wings",
  "boxmaster",
  "giant",
  "sub15",
  "sub30",
  "subway",
  "kebab",
  "durum",
  "tacos",
  "otacos",
  "pizza",
  "calzone",
  "sushi",
  "maki",
  "california",
  "nigiri",
  "sashimi",
  "poke",
  "gyoza",
  "croissant",
  "chocolatine",
  "quiche",
  "sandwich",
  "panini",
  "croque",
  "bagel",
  "crepe",
  "ramen",
  "pad",
  "nem",
  "nems",
  "falafel",
  "frite",
  "frites",
  "potatoes",
  "coca",
  "latte",
  "cappuccino",
  "frappuccino",
  "muffin",
]);

function normalizeLabel(value: string): string {
  return value
    .toLowerCase()
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/['’]/g, " ")
    .replace(/[^a-z0-9%\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function stripNoiseWords(normalized: string): string {
  return normalized
    .split(" ")
    .filter((word) => word && !NOISE_WORDS.has(word))
    .join(" ")
    .trim();
}

function singularizeFrenchPhrase(normalized: string): string {
  return normalized
    .split(" ")
    .map((word) => {
      if (word.length > 4 && word.endsWith("x") && !word.endsWith("oux")) {
        return word.slice(0, -1);
      }
      if (word.length > 3 && word.endsWith("s") && !word.endsWith("is")) {
        return word.slice(0, -1);
      }
      return word;
    })
    .join(" ")
    .trim();
}

function findInCatalog(
  searchFn: (query: string, limit?: number) => FoodItem[],
  queries: string[],
): FoodItem | null {
  for (const q of queries) {
    if (!q) continue;
    const hit = searchFn(q, 1)[0];
    if (hit) return hit;
  }
  return null;
}

function hasBrandMatch(normalizedQuery: string, brand?: string | null): boolean {
  if (!brand) return false;
  const brandNorm = normalizeLabel(brand);
  if (!brandNorm) return false;
  if (normalizedQuery.includes(brandNorm)) return true;
  return brandNorm
    .split(" ")
    .some((part) => part.length >= 4 && normalizedQuery.includes(part));
}

function hasFastFoodSignal(normalizedQuery: string): boolean {
  return normalizedQuery
    .split(/[\s-]+/)
    .some((word) => FASTFOOD_KEYWORDS.has(word));
}

export interface LocalPlateResolution {
  nutritionPer100g: FoodNutritionPer100g;
  nutritionSource: PlateNutritionSource;
  matchedCatalogName?: string;
}

/**
 * Résout un aliment identifié par l'IA vers les 302 références locales
 * afin d'obtenir les 38 nutriments vérifiés à 0 token :
 * 1. Produit de supermarché si la marque est reconnue (ex: HiPRO, Nutella, Fleury Michon)
 * 2. Fast-Food / Boulangerie si un mot-clé ou une enseigne fast-food est présent
 * 3. Aliments bruts Ciqual (ex: Blanc de poulet, Riz, Crevettes)
 * 4. Produit de supermarché générique en secours avant estimation IA
 */
export function resolvePlateFoodLocally(
  name: string,
  fallbackMacros: [number, number, number, number],
): LocalPlateResolution {
  const norm = normalizeLabel(name);
  const cleaned = stripNoiseWords(norm);
  const singular = singularizeFrenchPhrase(cleaned || norm);

  const exactQueries: string[] = [];
  for (const candidate of [name.trim(), norm, cleaned, singular]) {
    if (candidate && !exactQueries.includes(candidate)) {
      exactQueries.push(candidate);
    }
  }

  const fallbackTokens = (singular || cleaned || norm)
    .split(" ")
    .filter((t) => t.length >= 4 && !/^\d+%?$/.test(t));
  const allQueries = [...exactQueries];
  for (const tok of fallbackTokens) {
    if (!allQueries.includes(tok)) allQueries.push(tok);
  }

  // 1. Produit de marque supermarché explicite
  const marketHit = findInCatalog(searchSupermarketCatalog, exactQueries);
  if (marketHit && hasBrandMatch(norm, marketHit.brand)) {
    return {
      nutritionPer100g: { ...marketHit.nutritionPer100g },
      nutritionSource: "supermarket",
      matchedCatalogName: marketHit.name,
    };
  }

  // 2. Fast-Food / Boulangerie / Street-Food si enseigne ou plat typique détecté
  const ffHit = findInCatalog(searchFastFoodCatalog, exactQueries);
  if (
    ffHit &&
    (hasBrandMatch(norm, ffHit.brand) || hasFastFoodSignal(norm))
  ) {
    return {
      nutritionPer100g: { ...ffHit.nutritionPer100g },
      nutritionSource: "fastfood",
      matchedCatalogName: ffHit.name,
    };
  }

  // 3. Base de référence Ciqual (aliments bruts et cuisinés)
  const ciqualHit = findInCatalog(searchCiqualCatalog, allQueries);
  if (ciqualHit) {
    return {
      nutritionPer100g: { ...ciqualHit.nutritionPer100g },
      nutritionSource: "ciqual",
      matchedCatalogName: ciqualHit.name,
    };
  }

  // 4. Fallback Supermarché puis Fast-Food
  if (marketHit) {
    return {
      nutritionPer100g: { ...marketHit.nutritionPer100g },
      nutritionSource: "supermarket",
      matchedCatalogName: marketHit.name,
    };
  }
  if (ffHit) {
    return {
      nutritionPer100g: { ...ffHit.nutritionPer100g },
      nutritionSource: "fastfood",
      matchedCatalogName: ffHit.name,
    };
  }

  const [calories, protein, carbs, fat] = fallbackMacros;
  return {
    nutritionPer100g: {
      ...emptyFoodNutrition(),
      calories: Math.round(calories),
      protein: Math.round(protein * 10) / 10,
      carbs: Math.round(carbs * 10) / 10,
      fat: Math.round(fat * 10) / 10,
    },
    nutritionSource: "ai_estimated",
  };
}

// === Cache mémoire par empreinte SHA-256 (0 token sur photo identique) ===
const CACHE_TTL_MS = 30 * 60 * 1000;
const MAX_CACHE_ENTRIES = 60;

interface CacheEntry {
  expiresAt: number;
  response: PlateScanResponse;
}

const plateScanCache = new Map<string, CacheEntry>();

export function buildPlateCacheKey(
  imageBase64: string,
  mode: PlateScanMode,
  hint: string,
): string {
  return createHash("sha256")
    .update(mode)
    .update("|")
    .update(hint.trim().toLowerCase())
    .update("|")
    .update(imageBase64)
    .digest("hex");
}

export function getCachedPlateScan(key: string): PlateScanResponse | null {
  const entry = plateScanCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    plateScanCache.delete(key);
    return null;
  }
  return entry.response;
}

export function setCachedPlateScan(
  key: string,
  response: PlateScanResponse,
): void {
  if (plateScanCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = plateScanCache.keys().next().value;
    if (oldestKey) plateScanCache.delete(oldestKey);
  }
  plateScanCache.set(key, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    response,
  });
}

export function clearPlateScanCache(): void {
  plateScanCache.clear();
}
