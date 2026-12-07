import { emptyFoodNutrition, type FoodNutritionPer100g } from "@/modules/nutrition";
import type { FoodItem } from "./types";

interface FastFoodSeedInput {
  id: string;
  name: string;
  brand: string;
  category: string;
  baseUnit?: "g" | "ml";
  /** Poids officiel d'une portion / unité (ex: 1 Big Mac = 219 g) */
  servingGrams: number;
  servingLabel: string;
  /** Valeurs pour UNE portion complète (converties automatiquement pour 100g) */
  perServing: Partial<FoodNutritionPer100g>;
}

function makeFastFood(input: FastFoodSeedInput): FoodItem {
  const ratioTo100 = 100 / input.servingGrams;
  const nutritionPer100g = emptyFoodNutrition();

  for (const [key, value] of Object.entries(input.perServing)) {
    if (typeof value === "number" && Number.isFinite(value)) {
      const k = key as keyof FoodNutritionPer100g;
      nutritionPer100g[k] = Math.round(value * ratioTo100 * 100) / 100;
    }
  }

  return {
    id: `fastfood:${input.id}`,
    source: "fastfood",
    externalId: input.id,
    barcode: null,
    name: input.name,
    brand: input.brand,
    category: input.category,
    baseUnit: input.baseUnit ?? "g",
    defaultServingGrams: input.servingGrams,
    defaultServingLabel: input.servingLabel,
    imageUrl: null,
    nutriScore: null,
    nutritionPer100g,
  };
}

/**
 * Catalogue Fast-Food, Boulangerie, Street-Food & Restauration (tables officielles France & Ciqual).
 * Chaque entrée est calibrée sur le poids réel d'une portion pour un ajout en 1 clic.
 */
export const FASTFOOD_CATALOG: FoodItem[] = [
  // === McDONALD'S ===
  makeFastFood({
    id: "mcdo-big-mac",
    name: "Big Mac",
    brand: "McDonald's",
    category: "Fast-food • Burgers",
    servingGrams: 219,
    servingLabel: "1 Big Mac (219 g)",
    perServing: {
      calories: 509,
      protein: 27,
      carbs: 42,
      sugars: 8.6,
      fiber: 3.1,
      fat: 26,
      saturatedFat: 9.7,
      sodium: 920,
      calcium: 210,
      iron: 3.8,
    },
  }),
  makeFastFood({
    id: "mcdo-cheeseburger",
    name: "Cheeseburger",
    brand: "McDonald's",
    category: "Fast-food • Burgers",
    servingGrams: 119,
    servingLabel: "1 Cheeseburger (119 g)",
    perServing: {
      calories: 304,
      protein: 16,
      carbs: 31,
      sugars: 7.0,
      fiber: 1.9,
      fat: 13,
      saturatedFat: 5.9,
      sodium: 640,
    },
  }),
  makeFastFood({
    id: "mcdo-double-cheese",
    name: "Double Cheese",
    brand: "McDonald's",
    category: "Fast-food • Burgers",
    servingGrams: 165,
    servingLabel: "1 Double Cheese (165 g)",
    perServing: {
      calories: 445,
      protein: 26,
      carbs: 31,
      sugars: 7.4,
      fiber: 2.0,
      fat: 24,
      saturatedFat: 11.5,
      sodium: 960,
    },
  }),
  makeFastFood({
    id: "mcdo-mcchicken",
    name: "McChicken",
    brand: "McDonald's",
    category: "Fast-food • Burgers",
    servingGrams: 170,
    servingLabel: "1 McChicken (170 g)",
    perServing: {
      calories: 428,
      protein: 19,
      carbs: 41,
      sugars: 5.4,
      fiber: 2.4,
      fat: 21,
      saturatedFat: 2.8,
      sodium: 680,
    },
  }),
  makeFastFood({
    id: "mcdo-royal-deluxe",
    name: "Royal Deluxe",
    brand: "McDonald's",
    category: "Fast-food • Burgers",
    servingGrams: 229,
    servingLabel: "1 Royal Deluxe (229 g)",
    perServing: {
      calories: 530,
      protein: 28,
      carbs: 37,
      sugars: 7.2,
      fiber: 2.5,
      fat: 30,
      saturatedFat: 10.6,
      sodium: 920,
    },
  }),
  makeFastFood({
    id: "mcdo-nuggets-6",
    name: "Chicken McNuggets (boîte de 6)",
    brand: "McDonald's",
    category: "Fast-food • Poulet",
    servingGrams: 108,
    servingLabel: "6 McNuggets (108 g)",
    perServing: {
      calories: 268,
      protein: 17,
      carbs: 19,
      sugars: 0.4,
      fiber: 1.0,
      fat: 14,
      saturatedFat: 1.8,
      sodium: 480,
    },
  }),
  makeFastFood({
    id: "mcdo-frites-moyennes",
    name: "Frites moyennes",
    brand: "McDonald's",
    category: "Fast-food • Accompagnements",
    servingGrams: 114,
    servingLabel: "1 frite moyenne (114 g)",
    perServing: {
      calories: 331,
      protein: 3.9,
      carbs: 42,
      sugars: 0.4,
      fiber: 4.1,
      fat: 16,
      saturatedFat: 1.5,
      sodium: 250,
      potassium: 580,
    },
  }),
  makeFastFood({
    id: "mcdo-frites-grandes",
    name: "Grandes frites",
    brand: "McDonald's",
    category: "Fast-food • Accompagnements",
    servingGrams: 150,
    servingLabel: "1 grande frite (150 g)",
    perServing: {
      calories: 434,
      protein: 5.1,
      carbs: 55,
      sugars: 0.5,
      fiber: 5.4,
      fat: 21,
      saturatedFat: 2.0,
      sodium: 330,
    },
  }),
  makeFastFood({
    id: "mcdo-mcflurry-daim",
    name: "McFlurry (ex: Daim / Oreo / M&M's)",
    brand: "McDonald's",
    category: "Fast-food • Desserts",
    servingGrams: 185,
    servingLabel: "1 McFlurry (185 g)",
    perServing: {
      calories: 385,
      protein: 6.5,
      carbs: 56,
      sugars: 48,
      fat: 15,
      saturatedFat: 9.5,
      sodium: 140,
    },
  }),

  // === BURGER KING ===
  makeFastFood({
    id: "bk-whopper",
    name: "Whopper",
    brand: "Burger King",
    category: "Fast-food • Burgers",
    servingGrams: 278,
    servingLabel: "1 Whopper (278 g)",
    perServing: {
      calories: 640,
      protein: 28,
      carbs: 49,
      sugars: 11,
      fiber: 3.4,
      fat: 36,
      saturatedFat: 11,
      sodium: 1050,
    },
  }),
  makeFastFood({
    id: "bk-double-steakhouse",
    name: "Double Steakhouse",
    brand: "Burger King",
    category: "Fast-food • Burgers",
    servingGrams: 345,
    servingLabel: "1 Double Steakhouse (345 g)",
    perServing: {
      calories: 920,
      protein: 52,
      carbs: 54,
      sugars: 12,
      fiber: 3.8,
      fat: 54,
      saturatedFat: 22,
      sodium: 1680,
    },
  }),
  makeFastFood({
    id: "bk-crispy-chicken",
    name: "Crispy Chicken",
    brand: "Burger King",
    category: "Fast-food • Burgers",
    servingGrams: 210,
    servingLabel: "1 Crispy Chicken (210 g)",
    perServing: {
      calories: 565,
      protein: 23,
      carbs: 50,
      sugars: 7.5,
      fiber: 3.0,
      fat: 30,
      saturatedFat: 4.5,
      sodium: 980,
    },
  }),
  makeFastFood({
    id: "bk-onion-rings",
    name: "Onion Rings (x6)",
    brand: "Burger King",
    category: "Fast-food • Accompagnements",
    servingGrams: 85,
    servingLabel: "6 Onion Rings (85 g)",
    perServing: {
      calories: 240,
      protein: 3.5,
      carbs: 28,
      sugars: 3.2,
      fiber: 2.0,
      fat: 12.5,
      saturatedFat: 1.8,
      sodium: 390,
    },
  }),

  // === KFC ===
  makeFastFood({
    id: "kfc-tenders-5",
    name: "Tenders Crispy (x5)",
    brand: "KFC",
    category: "Fast-food • Poulet",
    servingGrams: 215,
    servingLabel: "5 Tenders (215 g)",
    perServing: {
      calories: 530,
      protein: 45,
      carbs: 30,
      sugars: 1.0,
      fiber: 1.8,
      fat: 25,
      saturatedFat: 3.5,
      sodium: 1250,
    },
  }),
  makeFastFood({
    id: "kfc-hot-wings-6",
    name: "Hot Wings (x6)",
    brand: "KFC",
    category: "Fast-food • Poulet",
    servingGrams: 180,
    servingLabel: "6 Hot Wings (180 g)",
    perServing: {
      calories: 480,
      protein: 32,
      carbs: 22,
      sugars: 0.8,
      fat: 29,
      saturatedFat: 6.5,
      sodium: 1120,
    },
  }),
  makeFastFood({
    id: "kfc-boxmaster",
    name: "Boxmaster Original",
    brand: "KFC",
    category: "Fast-food • Wraps",
    servingGrams: 300,
    servingLabel: "1 Boxmaster (300 g)",
    perServing: {
      calories: 690,
      protein: 34,
      carbs: 65,
      sugars: 5.5,
      fiber: 4.0,
      fat: 32,
      saturatedFat: 7.5,
      sodium: 1450,
    },
  }),

  // === SUBWAY ===
  makeFastFood({
    id: "subway-poulet-teriyaki-15",
    name: "Sub15 Poulet Teriyaki (pain complet + crudités)",
    brand: "Subway",
    category: "Fast-food • Sandwichs",
    servingGrams: 245,
    servingLabel: "1 Sub 15 cm (245 g)",
    perServing: {
      calories: 365,
      protein: 26,
      carbs: 52,
      sugars: 12,
      fiber: 4.5,
      fat: 5.2,
      saturatedFat: 1.3,
      sodium: 820,
    },
  }),
  makeFastFood({
    id: "subway-poulet-tikka-30",
    name: "Sub30 Poulet Tikka / Grillé (30 cm)",
    brand: "Subway",
    category: "Fast-food • Sandwichs",
    servingGrams: 480,
    servingLabel: "1 Sub 30 cm (480 g)",
    perServing: {
      calories: 680,
      protein: 52,
      carbs: 92,
      sugars: 14,
      fiber: 9.0,
      fat: 11,
      saturatedFat: 2.8,
      sodium: 1520,
    },
  }),

  // === STREET FOOD : KEBAB, TACOS FRANÇAIS, PIZZAS, SUSHI ===
  makeFastFood({
    id: "street-kebab-complet",
    name: "Kebab complet (pain pita, viande, crudités, sauce blanche)",
    brand: "Street-Food",
    category: "Fast-food • Kebab & Tacos",
    servingGrams: 380,
    servingLabel: "1 Kebab complet (380 g)",
    perServing: {
      calories: 780,
      protein: 42,
      carbs: 68,
      sugars: 7.5,
      fiber: 5.0,
      fat: 38,
      saturatedFat: 12,
      sodium: 1650,
    },
  }),
  makeFastFood({
    id: "street-assiette-kebab",
    name: "Assiette Kebab (viande + salade + blé/riz, sans frites)",
    brand: "Street-Food",
    category: "Fast-food • Kebab & Tacos",
    servingGrams: 420,
    servingLabel: "1 Assiette Kebab (420 g)",
    perServing: {
      calories: 690,
      protein: 48,
      carbs: 55,
      sugars: 5.0,
      fiber: 6.0,
      fat: 30,
      saturatedFat: 10,
      sodium: 1420,
    },
  }),
  makeFastFood({
    id: "otacos-m",
    name: "French Tacos M (1 viande, frites, sauce fromagère)",
    brand: "O'Tacos / Tacos",
    category: "Fast-food • Kebab & Tacos",
    servingGrams: 420,
    servingLabel: "1 Tacos M (420 g)",
    perServing: {
      calories: 1020,
      protein: 44,
      carbs: 98,
      sugars: 6.5,
      fiber: 5.5,
      fat: 49,
      saturatedFat: 18,
      sodium: 1950,
    },
  }),
  makeFastFood({
    id: "otacos-l",
    name: "French Tacos L (2 viandes, frites, sauce fromagère)",
    brand: "O'Tacos / Tacos",
    category: "Fast-food • Kebab & Tacos",
    servingGrams: 560,
    servingLabel: "1 Tacos L (560 g)",
    perServing: {
      calories: 1380,
      protein: 64,
      carbs: 122,
      sugars: 8.0,
      fiber: 7.0,
      fat: 69,
      saturatedFat: 25,
      sodium: 2550,
    },
  }),
  makeFastFood({
    id: "pizza-margherita",
    name: "Pizza Margherita (pâte classique)",
    brand: "Pizzeria / Domino's",
    category: "Fast-food • Pizzas",
    servingGrams: 350,
    servingLabel: "1/2 pizza moyenne ou 1 petite (350 g)",
    perServing: {
      calories: 820,
      protein: 32,
      carbs: 102,
      sugars: 9.0,
      fiber: 6.0,
      fat: 31,
      saturatedFat: 14,
      sodium: 1580,
      calcium: 420,
    },
  }),
  makeFastFood({
    id: "pizza-4-fromages",
    name: "Pizza 4 Fromages",
    brand: "Pizzeria / Domino's",
    category: "Fast-food • Pizzas",
    servingGrams: 350,
    servingLabel: "1/2 pizza moyenne (350 g)",
    perServing: {
      calories: 945,
      protein: 41,
      carbs: 94,
      sugars: 7.0,
      fiber: 5.0,
      fat: 44,
      saturatedFat: 24,
      sodium: 1820,
      calcium: 640,
    },
  }),
  makeFastFood({
    id: "pizza-pepperoni",
    name: "Pizza Pepperoni",
    brand: "Pizzeria / Domino's",
    category: "Fast-food • Pizzas",
    servingGrams: 350,
    servingLabel: "1/2 pizza moyenne (350 g)",
    perServing: {
      calories: 960,
      protein: 38,
      carbs: 96,
      sugars: 8.0,
      fiber: 5.5,
      fat: 46,
      saturatedFat: 19,
      sodium: 1980,
    },
  }),
  makeFastFood({
    id: "sushi-maki-saumon-6",
    name: "Maki Saumon (x6 pièces)",
    brand: "Restaurant Japonais",
    category: "Restauration • Japonais",
    servingGrams: 120,
    servingLabel: "6 Maki saumon (120 g)",
    perServing: {
      calories: 195,
      protein: 9.5,
      carbs: 28,
      sugars: 4.5,
      fiber: 1.0,
      fat: 4.5,
      omega3: 0.65,
      sodium: 380,
      iodine: 45,
    },
  }),
  makeFastFood({
    id: "sushi-california-saumon-avocat-6",
    name: "California Roll Saumon Avocat (x6 pièces)",
    brand: "Restaurant Japonais",
    category: "Restauration • Japonais",
    servingGrams: 165,
    servingLabel: "6 California rolls (165 g)",
    perServing: {
      calories: 310,
      protein: 11.5,
      carbs: 40,
      sugars: 6.0,
      fiber: 2.6,
      fat: 11.0,
      monounsaturatedFat: 5.2,
      omega3: 0.72,
      sodium: 490,
    },
  }),
  makeFastFood({
    id: "sushi-poke-bowl-saumon",
    name: "Poke Bowl Saumon Avocat Edamame Riz",
    brand: "Restauration • Bowl",
    category: "Restauration • Healthy",
    servingGrams: 450,
    servingLabel: "1 Poke Bowl moyen (450 g)",
    perServing: {
      calories: 640,
      protein: 32,
      carbs: 72,
      sugars: 11,
      fiber: 8.5,
      fat: 24,
      saturatedFat: 4.2,
      omega3: 1.8,
      sodium: 1180,
      potassium: 760,
      vitaminD: 8.5,
    },
  }),

  // === BOULANGERIE & SANDWICHERIE ===
  makeFastFood({
    id: "boulangerie-croissant",
    name: "Croissant au beurre",
    brand: "Boulangerie",
    category: "Boulangerie & Viennoiseries",
    servingGrams: 60,
    servingLabel: "1 croissant (60 g)",
    perServing: {
      calories: 255,
      protein: 5.1,
      carbs: 27,
      sugars: 5.4,
      fiber: 1.4,
      fat: 14,
      saturatedFat: 8.4,
      sodium: 240,
    },
  }),
  makeFastFood({
    id: "boulangerie-pain-chocolat",
    name: "Pain au chocolat / Chocolatine",
    brand: "Boulangerie",
    category: "Boulangerie & Viennoiseries",
    servingGrams: 70,
    servingLabel: "1 pain au chocolat (70 g)",
    perServing: {
      calories: 295,
      protein: 5.6,
      carbs: 32,
      sugars: 9.5,
      fiber: 2.0,
      fat: 16,
      saturatedFat: 9.5,
      sodium: 250,
    },
  }),
  makeFastFood({
    id: "boulangerie-jambon-beurre",
    name: "Sandwich Jambon-Beurre (demi-baguette)",
    brand: "Boulangerie",
    category: "Boulangerie & Sandwichs",
    servingGrams: 210,
    servingLabel: "1 jambon-beurre (210 g)",
    perServing: {
      calories: 495,
      protein: 22,
      carbs: 66,
      sugars: 3.5,
      fiber: 3.8,
      fat: 15,
      saturatedFat: 8.2,
      sodium: 1280,
    },
  }),
  makeFastFood({
    id: "boulangerie-sandwich-poulet-crudites",
    name: "Sandwich Poulet Crudités (baguette)",
    brand: "Boulangerie",
    category: "Boulangerie & Sandwichs",
    servingGrams: 240,
    servingLabel: "1 sandwich poulet (240 g)",
    perServing: {
      calories: 465,
      protein: 27,
      carbs: 58,
      sugars: 4.5,
      fiber: 4.5,
      fat: 13,
      saturatedFat: 2.5,
      sodium: 1050,
    },
  }),
  makeFastFood({
    id: "boulangerie-quiche-lorraine",
    name: "Quiche Lorraine (1 part)",
    brand: "Boulangerie / Traiteur",
    category: "Boulangerie & Traiteur",
    servingGrams: 160,
    servingLabel: "1 part de quiche (160 g)",
    perServing: {
      calories: 448,
      protein: 17,
      carbs: 29,
      sugars: 2.5,
      fiber: 1.5,
      fat: 29,
      saturatedFat: 15,
      sodium: 760,
    },
  }),

  // === BOISSONS, SODAS & CAFÉS ===
  makeFastFood({
    id: "boisson-coca-cola",
    name: "Coca-Cola Original",
    brand: "Coca-Cola",
    category: "Boissons & Sodas",
    baseUnit: "ml",
    servingGrams: 330,
    servingLabel: "1 canette (330 ml)",
    perServing: {
      calories: 139,
      protein: 0,
      carbs: 35,
      sugars: 35,
      fat: 0,
      sodium: 10,
    },
  }),
  makeFastFood({
    id: "boisson-coca-zero",
    name: "Coca-Cola Sans Sucres (Zero)",
    brand: "Coca-Cola",
    category: "Boissons & Sodas",
    baseUnit: "ml",
    servingGrams: 330,
    servingLabel: "1 canette (330 ml)",
    perServing: {
      calories: 1,
      protein: 0,
      carbs: 0,
      sugars: 0,
      fat: 0,
      sodium: 25,
    },
  }),
  makeFastFood({
    id: "boisson-starbucks-latte",
    name: "Caffè Latte Grande (lait demi-écrémé)",
    brand: "Starbucks",
    category: "Boissons & Cafés",
    baseUnit: "ml",
    servingGrams: 470,
    servingLabel: "1 Grande (470 ml)",
    perServing: {
      calories: 190,
      protein: 12,
      carbs: 19,
      sugars: 18,
      fat: 7,
      saturatedFat: 4.5,
      calcium: 390,
      sodium: 160,
    },
  }),
  makeFastFood({
    id: "boisson-biere-blonde",
    name: "Bière blonde (5% vol.)",
    brand: "Bar / Brasserie",
    category: "Boissons alcoolisées",
    baseUnit: "ml",
    servingGrams: 330,
    servingLabel: "1 demi / bouteille (330 ml)",
    perServing: {
      calories: 142,
      protein: 1.5,
      carbs: 11.5,
      sugars: 0.5,
      fat: 0,
      alcohol: 13.2,
      potassium: 90,
    },
  }),
];

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/**
 * Recherche instantanée dans le catalogue Fast-Food, Boulangerie & Restauration.
 */
export function searchFastFoodCatalog(query: string, limit = 15): FoodItem[] {
  const trimmed = query.trim();
  if (!trimmed) {
    return FASTFOOD_CATALOG.slice(0, limit);
  }

  const tokens = normalizeText(trimmed).split(/\s+/).filter(Boolean);

  const scored = FASTFOOD_CATALOG.map((food) => {
    const haystack = normalizeText(
      `${food.name} ${food.brand ?? ""} ${food.category ?? ""}`,
    );
    const nameNorm = normalizeText(food.name);
    const brandNorm = normalizeText(food.brand ?? "");

    const matchesAll = tokens.every((token) => haystack.includes(token));
    if (!matchesAll) return null;

    let score = 1;
    if (nameNorm.startsWith(tokens[0]) || brandNorm.startsWith(tokens[0])) {
      score += 3;
    }
    if (nameNorm.includes(normalizeText(trimmed))) score += 2;

    return { food, score };
  }).filter((entry): entry is { food: FoodItem; score: number } => entry !== null);

  scored.sort(
    (a, b) => b.score - a.score || a.food.name.localeCompare(b.food.name, "fr"),
  );

  return scored.slice(0, limit).map((entry) => entry.food);
}
