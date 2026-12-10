import type { MealType } from "@/modules/diary";

/**
 * Identifiants des 19 recettes du catalogue possédant leur propre photo studio
 * générée en WebP 800×450 dans `public/meals/recipes/<id>.webp`.
 */
export const VERIFIED_RECIPE_PHOTO_IDS = [
  "cat-porridge-skyr-banane",
  "cat-avocado-egg-toast",
  "cat-omelette-epinards-emmental",
  "cat-overnight-oats-choco-noisette",
  "cat-bowl-poulet-riz-brocoli",
  "cat-salade-quinoa-thon-avocat",
  "cat-boeuf-patate-douce-haricots",
  "cat-poke-saumon-riz-avocat",
  "cat-pates-poulet-epinards-emmental",
  "cat-saumon-patate-douce-brocoli",
  "cat-pates-completes-dinde-tomate",
  "cat-poelee-pois-chiches-epinards-oeufs",
  "cat-poulet-patate-douce-poivron",
  "cat-snack-skyr-fraises-chocolat",
  "cat-snack-pomme-amandes",
  "cat-snack-shaker-whey-banane",
  "cat-snack-kiwi-noix",
  "cat-snack-fromage-blanc-myrtilles",
  "cat-snack-orange-chocolat-amandes",
] as const;

export type VerifiedRecipePhotoId = (typeof VERIFIED_RECIPE_PHOTO_IDS)[number];

const VERIFIED_PHOTO_SET = new Set<string>(VERIFIED_RECIPE_PHOTO_IDS);

export const DEFAULT_MEAL_PHOTOS: Record<MealType, string> = {
  breakfast: "/meals/recipes/cat-porridge-skyr-banane.webp",
  lunch: "/meals/recipes/cat-bowl-poulet-riz-brocoli.webp",
  dinner: "/meals/recipes/cat-saumon-patate-douce-brocoli.webp",
  snack: "/meals/recipes/cat-snack-skyr-fraises-chocolat.webp",
};

const CATALOG_PHOTO_ALIASES: Record<string, VerifiedRecipePhotoId> = {
  "cat-bowl-fromage-blanc-myrtilles": "cat-snack-fromage-blanc-myrtilles",
  "cat-pancakes-avoine-banane-whey": "cat-porridge-skyr-banane",
  "cat-yaourt-grec-kiwi-noix": "cat-snack-kiwi-noix",
  "cat-brouillade-saumon-pain-complet": "cat-avocado-egg-toast",
  "cat-smoothie-bowl-fraises-whey": "cat-snack-skyr-fraises-chocolat",
  "cat-tartines-pb-pomme-cannelle": "cat-snack-pomme-amandes",
  "cat-brunch-dinde-oeufs-tomates": "cat-poelee-pois-chiches-epinards-oeufs",
  "cat-bowl-veggie-lentilles-tofu": "cat-poelee-pois-chiches-epinards-oeufs",
  "cat-buddha-bowl-pois-chiches-patate": "cat-poelee-pois-chiches-epinards-oeufs",
  "cat-dinde-riz-complet-poivron": "cat-poulet-patate-douce-poivron",
  "cat-salade-lentilles-oeufs-carottes": "cat-salade-quinoa-thon-avocat",
  "cat-cabillaud-pommes-terre-haricots": "cat-saumon-patate-douce-brocoli",
  "cat-boeuf-quinoa-courgette-tomate": "cat-boeuf-patate-douce-haricots",
  "cat-salade-poulet-avocat-concombre": "cat-bowl-poulet-riz-brocoli",
  "cat-cabillaud-riz-complet-courgette": "cat-saumon-patate-douce-brocoli",
  "cat-thon-pommes-terre-tomate-oeuf": "cat-salade-quinoa-thon-avocat",
  "cat-tofu-brocoli-riz-basmati": "cat-bowl-poulet-riz-brocoli",
  "cat-saumon-quinoa-epinards": "cat-saumon-patate-douce-brocoli",
  "cat-dinde-haricots-pommes-terre": "cat-poulet-patate-douce-poivron",
  "cat-dhal-lentilles-carottes-riz": "cat-poelee-pois-chiches-epinards-oeufs",
  "cat-omelette-courgette-pommes-terre": "cat-omelette-epinards-emmental",
  "cat-boeuf-brocoli-riz-complet": "cat-boeuf-patate-douce-haricots",
  "cat-snack-banane-peanut-butter": "cat-snack-shaker-whey-banane",
  "cat-snack-oeufs-durs-carottes": "cat-omelette-epinards-emmental",
  "cat-snack-yaourt-grec-pomme": "cat-snack-pomme-amandes",
};

interface PhotoDescriptor {
  photoId: VerifiedRecipePhotoId;
  mealTypes: MealType[];
  keywords: string[];
}

const PHOTO_DESCRIPTORS: PhotoDescriptor[] = [
  {
    photoId: "cat-poke-saumon-riz-avocat",
    mealTypes: ["lunch", "dinner"],
    keywords: ["poke", "saumon", "riz", "avocat", "carotte", "concombre"],
  },
  {
    photoId: "cat-saumon-patate-douce-brocoli",
    mealTypes: ["dinner", "lunch"],
    keywords: [
      "saumon",
      "cabillaud",
      "colin",
      "merlu",
      "dorade",
      "truite",
      "poisson",
      "pave",
      "patate douce",
      "haricot",
    ],
  },
  {
    photoId: "cat-salade-quinoa-thon-avocat",
    mealTypes: ["lunch", "dinner"],
    keywords: ["thon", "nicoise", "quinoa", "salade", "concombre", "avocat"],
  },
  {
    photoId: "cat-pates-poulet-epinards-emmental",
    mealTypes: ["lunch", "dinner"],
    keywords: [
      "pate",
      "spaghetti",
      "penne",
      "tagliatelle",
      "fusilli",
      "poulet",
      "epinard",
      "emmental",
      "creme",
    ],
  },
  {
    photoId: "cat-pates-completes-dinde-tomate",
    mealTypes: ["dinner", "lunch"],
    keywords: [
      "pate",
      "spaghetti",
      "penne",
      "tagliatelle",
      "fusilli",
      "dinde",
      "tomate",
      "bolognaise",
      "basilic",
    ],
  },
  {
    photoId: "cat-poulet-patate-douce-poivron",
    mealTypes: ["dinner", "lunch"],
    keywords: [
      "poulet",
      "dinde",
      "volaille",
      "patate douce",
      "poivron",
      "curry",
      "wok",
    ],
  },
  {
    photoId: "cat-bowl-poulet-riz-brocoli",
    mealTypes: ["lunch", "dinner"],
    keywords: [
      "bowl",
      "poulet",
      "riz",
      "brocoli",
      "avocat",
      "basmati",
      "grillé",
      "grille",
    ],
  },
  {
    photoId: "cat-boeuf-patate-douce-haricots",
    mealTypes: ["lunch", "dinner"],
    keywords: [
      "boeuf",
      "steak",
      "viande",
      "hache",
      "bavette",
      "entrecote",
      "haricot",
      "patate douce",
    ],
  },
  {
    photoId: "cat-poelee-pois-chiches-epinards-oeufs",
    mealTypes: ["dinner", "lunch"],
    keywords: [
      "pois chiche",
      "lentille",
      "tofu",
      "dhal",
      "buddha",
      "vegetal",
      "vegan",
      "veggie",
      "poelee",
      "epinard",
    ],
  },
  {
    photoId: "cat-avocado-egg-toast",
    mealTypes: ["breakfast", "lunch"],
    keywords: ["tartine", "toast", "avocat", "pain", "poche", "oeuf"],
  },
  {
    photoId: "cat-omelette-epinards-emmental",
    mealTypes: ["breakfast", "dinner"],
    keywords: [
      "omelette",
      "tortilla",
      "frittata",
      "oeuf",
      "brouille",
      "epinard",
      "emmental",
    ],
  },
  {
    photoId: "cat-overnight-oats-choco-noisette",
    mealTypes: ["breakfast", "snack"],
    keywords: ["overnight", "chocolat", "cacao", "noisette", "lait", "avoine"],
  },
  {
    photoId: "cat-porridge-skyr-banane",
    mealTypes: ["breakfast"],
    keywords: [
      "porridge",
      "flocon",
      "avoine",
      "pancake",
      "crepe",
      "gaufre",
      "muesli",
      "granola",
      "banane",
      "skyr",
    ],
  },
  {
    photoId: "cat-snack-skyr-fraises-chocolat",
    mealTypes: ["snack", "breakfast"],
    keywords: [
      "fraise",
      "smoothie",
      "framboise",
      "fruits rouges",
      "skyr",
      "chocolat",
    ],
  },
  {
    photoId: "cat-snack-fromage-blanc-myrtilles",
    mealTypes: ["snack", "breakfast"],
    keywords: ["fromage blanc", "myrtille", "yaourt", "cottage", "faisses"],
  },
  {
    photoId: "cat-snack-kiwi-noix",
    mealTypes: ["snack", "breakfast"],
    keywords: ["kiwi", "noix", "yaourt grec", "cerneau"],
  },
  {
    photoId: "cat-snack-pomme-amandes",
    mealTypes: ["snack", "breakfast"],
    keywords: ["pomme", "cannelle", "amande", "compote"],
  },
  {
    photoId: "cat-snack-shaker-whey-banane",
    mealTypes: ["snack", "breakfast"],
    keywords: [
      "shaker",
      "whey",
      "proteine",
      "banane",
      "cacahuete",
      "peanut",
    ],
  },
  {
    photoId: "cat-snack-orange-chocolat-amandes",
    mealTypes: ["snack"],
    keywords: ["orange", "clementine", "mandarine", "chocolat", "amande"],
  },
];

function normalizeSearchText(value: string): string {
  return value
    .toLowerCase()
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/**
 * Retourne le chemin WebP local vérifié pour une recette du catalogue.
 */
export function getCatalogRecipePhoto(
  recipeId: string,
  mealType: MealType,
): string {
  if (VERIFIED_PHOTO_SET.has(recipeId)) {
    return `/meals/recipes/${recipeId}.webp`;
  }
  const alias = CATALOG_PHOTO_ALIASES[recipeId];
  if (alias) {
    return `/meals/recipes/${alias}.webp`;
  }
  return DEFAULT_MEAL_PHOTOS[mealType];
}

/**
 * Associe automatiquement une photo WebP locale cohérente à un plat personnel ou communautaire
 * à partir de son nom, de ses ingrédients et du moment de repas.
 */
export function resolveFallbackRecipePhoto(params: {
  name: string;
  ingredients?: string[];
  mealType?: MealType;
}): string {
  const normalizedName = normalizeSearchText(params.name);
  const normalizedIngredients = normalizeSearchText(
    (params.ingredients ?? []).join(" "),
  );
  const mealType = params.mealType;

  let bestPhoto: VerifiedRecipePhotoId | null = null;
  let bestScore = 0;

  for (const descriptor of PHOTO_DESCRIPTORS) {
    let score = 0;
    for (const kw of descriptor.keywords) {
      if (normalizedName.includes(kw)) {
        score += 3;
      } else if (normalizedIngredients.includes(kw)) {
        score += 1;
      }
    }

    if (score > 0 && mealType && descriptor.mealTypes.includes(mealType)) {
      score += 1;
    }

    if (score > bestScore) {
      bestScore = score;
      bestPhoto = descriptor.photoId;
    }
  }

  if (bestPhoto) {
    return `/meals/recipes/${bestPhoto}.webp`;
  }

  return DEFAULT_MEAL_PHOTOS[mealType ?? "lunch"];
}
