import type { MealType } from "@/modules/diary";
import { CIQUAL_CATALOG } from "@/modules/foods";
import { EXTRA_CATALOG_SEEDS } from "./catalog-extra";
import { getCatalogRecipePhoto } from "./photo-matcher";
import {
  buildSavedRecipe,
  type RecipeIngredient,
  type SavedRecipe,
} from "./types";

export interface CatalogRecipe extends SavedRecipe {
  mealType: MealType;
  prepMinutes: number;
  tags: string[];
  steps: string[];
  imageUrl: string;
  authorName?: string;
  isCommunity?: boolean;
}

export interface CatalogSeed {
  id: string;
  name: string;
  description: string;
  mealType: MealType;
  prepMinutes: number;
  servings: number;
  tags: string[];
  steps: string[];
  ingredients: Array<{ ciqualId: string; grams: number }>;
}

function makeCatalogRecipe(seed: CatalogSeed): CatalogRecipe {
  const resolved: RecipeIngredient[] = [];
  for (const ing of seed.ingredients) {
    const food = CIQUAL_CATALOG.find((f) => f.externalId === ing.ciqualId);
    if (food) {
      resolved.push({
        id: `${seed.id}-${ing.ciqualId}`,
        food,
        quantityGrams: ing.grams,
      });
    }
  }

  const base = buildSavedRecipe({
    id: seed.id,
    name: seed.name,
    description: seed.description,
    servings: seed.servings,
    ingredients: resolved,
  });

  return {
    ...base,
    mealType: seed.mealType,
    prepMinutes: seed.prepMinutes,
    tags: seed.tags,
    steps: seed.steps,
    imageUrl: getCatalogRecipePhoto(seed.id, seed.mealType, {
      name: seed.name,
      ingredients: resolved.map((r) => r.food.name),
    }),
  };
}

/**
 * Catalogue complet de 110 recettes équilibrées & variées (26 petit-déj, 30 déjeuners,
 * 30 dîners, 24 collations) construites sur les données Ciqual ANSES.
 */
export const RECIPES_CATALOG: CatalogRecipe[] = [
  // =========================================================================
  // PETIT-DÉJEUNERS (11)
  // =========================================================================
  makeCatalogRecipe({
    id: "cat-porridge-skyr-banane",
    name: "Porridge Protéiné Skyr, Banane & Myrtilles",
    description: "Crémeux, rassasiant et idéal pour tenir toute la matinée sans fringale.",
    mealType: "breakfast",
    prepMinutes: 5,
    servings: 1,
    tags: ["Riche en protéines", "Rapide", "Végétarien"],
    steps: [
      "Fais chauffer les flocons d'avoine 2 min avec un peu d'eau ou de lait.",
      "Incorpore le skyr nature hors du feu pour une texture onctueuse.",
      "Ajoute la banane en rondelles, les myrtilles fraîches et les amandes effilées.",
    ],
    ingredients: [
      { ciqualId: "9311", grams: 60 },
      { ciqualId: "19585", grams: 150 },
      { ciqualId: "13005", grams: 100 },
      { ciqualId: "13028", grams: 50 },
      { ciqualId: "15000", grams: 15 },
    ],
  }),
  makeCatalogRecipe({
    id: "cat-avocado-egg-toast",
    name: "Tartines Complètes Avocat & Œufs Pochés",
    description: "Petit-déjeuner salé riche en bons lipides et protéines complètes.",
    mealType: "breakfast",
    prepMinutes: 8,
    servings: 1,
    tags: ["Salé", "Rapide", "Végétarien"],
    steps: [
      "Fais griller 2 tranches de pain complet.",
      "Écrase l'avocat avec citron, sel et poivre sur le pain.",
      "Dépose 2 œufs pochés ou mollets par-dessus.",
    ],
    ingredients: [
      { ciqualId: "7110", grams: 65 },
      { ciqualId: "13004", grams: 80 },
      { ciqualId: "22000", grams: 120 },
    ],
  }),
  makeCatalogRecipe({
    id: "cat-bowl-fromage-blanc-myrtilles",
    name: "Bowl Fromage Blanc 0%, Myrtilles & Peanut Butter",
    description: "Ultra-rapide (3 min), riche en antioxydants et très peu calorique.",
    mealType: "breakfast",
    prepMinutes: 3,
    servings: 1,
    tags: ["Riche en protéines", "Sèche", "Rapide", "Végétarien"],
    steps: [
      "Verse le fromage blanc 0% dans un bol avec les flocons d'avoine.",
      "Ajoute les myrtilles fraîches et le beurre de cacahuète en filet.",
    ],
    ingredients: [
      { ciqualId: "19593", grams: 200 },
      { ciqualId: "9311", grams: 40 },
      { ciqualId: "13028", grams: 80 },
      { ciqualId: "15201", grams: 15 },
    ],
  }),
  makeCatalogRecipe({
    id: "cat-omelette-epinards-emmental",
    name: "Omelette Protéinée Épinards & Emmental",
    description: "Zéro sucre ajouté, haute satiété et excellente source de fer et vitamine K.",
    mealType: "breakfast",
    prepMinutes: 7,
    servings: 1,
    tags: ["Riche en protéines", "Low-carb", "Végétarien"],
    steps: [
      "Fais tomber les épinards 2 min dans une poêle avec l'huile d'olive.",
      "Bats les œufs et blancs d'œuf, verse dans la poêle et parsème d'emmental.",
      "Replie dès que l'omelette est baveuse.",
    ],
    ingredients: [
      { ciqualId: "22000", grams: 120 },
      { ciqualId: "22001", grams: 100 },
      { ciqualId: "20059", grams: 80 },
      { ciqualId: "12115", grams: 25 },
      { ciqualId: "17270", grams: 5 },
    ],
  }),
  makeCatalogRecipe({
    id: "cat-pancakes-avoine-banane-whey",
    name: "Pancakes Protéinés Avoine, Banane & Whey",
    description: "Moelleux, sans sucre raffiné, 36 g de protéines dès le réveil.",
    mealType: "breakfast",
    prepMinutes: 10,
    servings: 1,
    tags: ["Riche en protéines", "Gourmand", "Végétarien"],
    steps: [
      "Mixe les flocons d'avoine, la banane, la whey, l'œuf et un trait de lait.",
      "Cuis 3–4 petits pancakes 2 min par face dans une poêle antiadhésive.",
      "Sers avec quelques fraises fraîches.",
    ],
    ingredients: [
      { ciqualId: "9311", grams: 50 },
      { ciqualId: "13005", grams: 100 },
      { ciqualId: "99001", grams: 25 },
      { ciqualId: "22000", grams: 60 },
      { ciqualId: "19041", grams: 60 },
      { ciqualId: "13014", grams: 80 },
    ],
  }),
  makeCatalogRecipe({
    id: "cat-overnight-oats-choco-noisette",
    name: "Overnight Oats Chocolat Noir 85% & Lait",
    description: "Préparé la veille en 2 minutes : prêt à déguster dès le matin.",
    mealType: "breakfast",
    prepMinutes: 3,
    servings: 1,
    tags: ["Rapide", "Gourmand", "Végétarien"],
    steps: [
      "Mélange flocons d'avoine, lait demi-écrémé et skyr dans un bocal la veille.",
      "Laisse reposer au frais toute la nuit.",
      "Ajoute les copeaux de chocolat noir 85% et la banane le matin.",
    ],
    ingredients: [
      { ciqualId: "9311", grams: 55 },
      { ciqualId: "19041", grams: 150 },
      { ciqualId: "19585", grams: 100 },
      { ciqualId: "31005", grams: 15 },
      { ciqualId: "13005", grams: 80 },
    ],
  }),
  makeCatalogRecipe({
    id: "cat-yaourt-grec-kiwi-noix",
    name: "Bol Yaourt Grec, Kiwis & Cerneaux de Noix",
    description: "Explosion de Vitamine C et d'Oméga-3 pour démarrer la journée.",
    mealType: "breakfast",
    prepMinutes: 4,
    servings: 1,
    tags: ["Oméga-3", "Rapide", "Végétarien"],
    steps: [
      "Dispose le yaourt grec dans un bol avec 30 g de flocons d'avoine.",
      "Ajoute 2 kiwis coupés en dés et les noix concassées.",
    ],
    ingredients: [
      { ciqualId: "19594", grams: 150 },
      { ciqualId: "13021", grams: 150 },
      { ciqualId: "15005", grams: 25 },
      { ciqualId: "9311", grams: 30 },
    ],
  }),
  makeCatalogRecipe({
    id: "cat-brouillade-saumon-pain-complet",
    name: "Œufs Brouillés, Pavé de Saumon & Pain Complet",
    description: "Brunch haut en protéines et Vitamine D, parfait le week-end.",
    mealType: "breakfast",
    prepMinutes: 10,
    servings: 1,
    tags: ["Salé", "Oméga-3", "Riche en protéines"],
    steps: [
      "Brouille 2 œufs à feu doux jusqu'à obtenir une texture crémeuse.",
      "Sers sur du pain complet grillé avec des lamelles de saumon cuit et ciboulette.",
    ],
    ingredients: [
      { ciqualId: "22000", grams: 120 },
      { ciqualId: "26036", grams: 80 },
      { ciqualId: "7110", grams: 60 },
      { ciqualId: "20047", grams: 80 },
    ],
  }),
  makeCatalogRecipe({
    id: "cat-smoothie-bowl-fraises-whey",
    name: "Smoothie Bowl Fraises, Banane & Whey Isolate",
    description: "Frais, vitaminé et ultra-protéiné pour les matins pressés.",
    mealType: "breakfast",
    prepMinutes: 4,
    servings: 1,
    tags: ["Riche en protéines", "Rapide", "Sèche"],
    steps: [
      "Mixe les fraises, la banane, la whey et le lait jusqu'à texture épaisse.",
      "Parseme d'amandes et d'avoine juste avant de servir.",
    ],
    ingredients: [
      { ciqualId: "13014", grams: 150 },
      { ciqualId: "13005", grams: 100 },
      { ciqualId: "99001", grams: 30 },
      { ciqualId: "19041", grams: 150 },
      { ciqualId: "15000", grams: 15 },
    ],
  }),
  makeCatalogRecipe({
    id: "cat-tartines-pb-pomme-cannelle",
    name: "Tartines Complètes Peanut Butter, Pomme & Skyr",
    description: "Croquant, doux et parfaitement équilibré en fibres et protéines.",
    mealType: "breakfast",
    prepMinutes: 5,
    servings: 1,
    tags: ["Rapide", "Végétarien", "Fibres"],
    steps: [
      "Grille le pain complet et tartine le beurre de cacahuète 100%.",
      "Dépose de fines lamelles de pomme saupoudrées de cannelle et sers le skyr à côté.",
    ],
    ingredients: [
      { ciqualId: "7110", grams: 65 },
      { ciqualId: "15201", grams: 20 },
      { ciqualId: "13050", grams: 150 },
      { ciqualId: "19585", grams: 150 },
    ],
  }),
  makeCatalogRecipe({
    id: "cat-brunch-dinde-oeufs-tomates",
    name: "Assiette Brunch Dinde, Œufs & Orange Fraîche",
    description: "Petit-déjeuner salé très riche en protéines et Vitamine C.",
    mealType: "breakfast",
    prepMinutes: 10,
    servings: 1,
    tags: ["Salé", "Riche en protéines", "Sèche"],
    steps: [
      "Fais griller l'escalope de dinde émincée avec les tomates cerises.",
      "Cuis 2 œufs au plat et déguste avec une orange fraîche en quartiers.",
    ],
    ingredients: [
      { ciqualId: "36301", grams: 100 },
      { ciqualId: "22000", grams: 120 },
      { ciqualId: "20047", grams: 100 },
      { ciqualId: "13034", grams: 150 },
      { ciqualId: "7110", grams: 40 },
    ],
  }),

  // =========================================================================
  // DÉJEUNERS (12)
  // =========================================================================
  makeCatalogRecipe({
    id: "cat-bowl-poulet-riz-brocoli",
    name: "Bowl Poulet Grillé, Riz Basmati, Brocoli & Avocat",
    description: "Le classique musculation & sèche : simple, équilibré et hyper efficace.",
    mealType: "lunch",
    prepMinutes: 15,
    servings: 1,
    tags: ["Riche en protéines", "Sèche", "Classique"],
    steps: [
      "Saisis le blanc de poulet aux herbes puis tranche-le finement.",
      "Cuis le brocoli à la vapeur 6 min pour garder les vitamines.",
      "Assemble avec le riz basmati chaud, 1/2 avocat en lamelles et un filet d'huile d'olive.",
    ],
    ingredients: [
      { ciqualId: "36005", grams: 160 },
      { ciqualId: "9104", grams: 160 },
      { ciqualId: "20057", grams: 150 },
      { ciqualId: "13004", grams: 60 },
      { ciqualId: "17270", grams: 5 },
    ],
  }),
  makeCatalogRecipe({
    id: "cat-salade-quinoa-thon-avocat",
    name: "Salade Fraîcheur Quinoa, Thon & Avocat",
    description: "Prête en 10 min, idéale en lunchbox au travail ou à la fac.",
    mealType: "lunch",
    prepMinutes: 10,
    servings: 1,
    tags: ["Riche en protéines", "Rapide", "Lunchbox"],
    steps: [
      "Mélange le quinoa cuit refroidi avec le thon égoutté.",
      "Ajoute tomate, concombre et avocat coupés en dés.",
      "Assaisonne avec huile d'olive, citron et herbes fraîches.",
    ],
    ingredients: [
      { ciqualId: "9340", grams: 150 },
      { ciqualId: "26053", grams: 130 },
      { ciqualId: "13004", grams: 70 },
      { ciqualId: "20047", grams: 100 },
      { ciqualId: "20019", grams: 80 },
      { ciqualId: "17270", grams: 8 },
    ],
  }),
  makeCatalogRecipe({
    id: "cat-boeuf-patate-douce-haricots",
    name: "Steak 5%, Patate Douce Rôtie & Haricots Verts",
    description: "Riche en fer, zinc, vitamine B12 et vitamine A pour une énergie stable.",
    mealType: "lunch",
    prepMinutes: 20,
    servings: 1,
    tags: ["Riche en protéines", "Sèche", "Énergie"],
    steps: [
      "Coupe la patate douce en cubes et rôtis-la au four ou airfryer 18 min.",
      "Fais revenir les haricots verts 5 min avec un peu d'ail.",
      "Saisis le steak haché 5% à la poêle selon ta cuisson préférée.",
    ],
    ingredients: [
      { ciqualId: "6250", grams: 150 },
      { ciqualId: "4101", grams: 200 },
      { ciqualId: "20061", grams: 150 },
      { ciqualId: "17270", grams: 8 },
    ],
  }),
  makeCatalogRecipe({
    id: "cat-bowl-veggie-lentilles-tofu",
    name: "Bowl Végétal Lentilles, Tofu & Poivron Rouge",
    description: "100% végétal, bourré de fibres, fer et vitamine C.",
    mealType: "lunch",
    prepMinutes: 15,
    servings: 1,
    tags: ["Végétarien", "Végan", "Fibres"],
    steps: [
      "Fais dorer les dés de tofu ferme à la poêle avec huile d'olive et curry.",
      "Ajoute le poivron rouge émincé et les lentilles vertes cuites.",
      "Sers chaud sur un lit d'épinards frais.",
    ],
    ingredients: [
      { ciqualId: "20904", grams: 140 },
      { ciqualId: "20505", grams: 180 },
      { ciqualId: "20087", grams: 100 },
      { ciqualId: "20059", grams: 60 },
      { ciqualId: "17270", grams: 10 },
    ],
  }),
  makeCatalogRecipe({
    id: "cat-poke-saumon-riz-avocat",
    name: "Poke Bowl Maison Saumon, Riz & Carottes Croquantes",
    description: "Version maison ultra-maîtrisée en calories, riche en Oméga-3.",
    mealType: "lunch",
    prepMinutes: 12,
    servings: 1,
    tags: ["Oméga-3", "Lunchbox", "Rapide"],
    steps: [
      "Dispose le riz basmati tiède au fond d'un grand bol.",
      "Ajoute le saumon en cubes, l'avocat, le concombre et les carottes râpées.",
      "Termine par un trait de sauce soja légère et graines de sésame.",
    ],
    ingredients: [
      { ciqualId: "26036", grams: 140 },
      { ciqualId: "9104", grams: 160 },
      { ciqualId: "13004", grams: 70 },
      { ciqualId: "20019", grams: 80 },
      { ciqualId: "20009", grams: 70 },
    ],
  }),
  makeCatalogRecipe({
    id: "cat-pates-poulet-epinards-emmental",
    name: "Pâtes Complètes Poulet, Épinards & Emmental",
    description: "Repas complet idéal avant ou après une grosse séance de sport.",
    mealType: "lunch",
    prepMinutes: 15,
    servings: 1,
    tags: ["Riche en protéines", "Post-sport"],
    steps: [
      "Fais dorer les lamelles de poulet dans l'huile d'olive puis ajoute les épinards.",
      "Mélange avec les pâtes complètes cuites et l'emmental râpé.",
    ],
    ingredients: [
      { ciqualId: "9811", grams: 200 },
      { ciqualId: "36005", grams: 150 },
      { ciqualId: "20059", grams: 100 },
      { ciqualId: "12115", grams: 25 },
      { ciqualId: "17270", grams: 8 },
    ],
  }),
  makeCatalogRecipe({
    id: "cat-buddha-bowl-pois-chiches-patate",
    name: "Buddha Bowl Pois Chiches Rôtis, Patate Douce & Avocat",
    description: "Coloré, très rassasiant et riche en potassium, fibres et vitamines A & E.",
    mealType: "lunch",
    prepMinutes: 20,
    servings: 1,
    tags: ["Végétarien", "Végan", "Fibres"],
    steps: [
      "Rôtis la patate douce et les pois chiches au four avec paprika fumé et huile d'olive.",
      "Assemble dans un bol avec épinards frais, tomates et lamelles d'avocat.",
    ],
    ingredients: [
      { ciqualId: "20532", grams: 160 },
      { ciqualId: "4101", grams: 180 },
      { ciqualId: "13004", grams: 70 },
      { ciqualId: "20059", grams: 70 },
      { ciqualId: "20047", grams: 90 },
      { ciqualId: "17270", grams: 8 },
    ],
  }),
  makeCatalogRecipe({
    id: "cat-dinde-riz-complet-poivron",
    name: "Wok Dinde, Riz Complet & Poivron Rouge",
    description: "Riche en vitamine C et protéines maigres, prêt en 12 minutes chrono.",
    mealType: "lunch",
    prepMinutes: 12,
    servings: 1,
    tags: ["Riche en protéines", "Sèche", "Rapide"],
    steps: [
      "Saisis l'escalope de dinde émincée à feu vif avec poivron et courgette.",
      "Ajoute le riz complet cuit et fais sauter 2 min avec ail et gingembre.",
    ],
    ingredients: [
      { ciqualId: "36301", grams: 170 },
      { ciqualId: "9102", grams: 170 },
      { ciqualId: "20087", grams: 120 },
      { ciqualId: "20020", grams: 120 },
      { ciqualId: "17270", grams: 8 },
    ],
  }),
  makeCatalogRecipe({
    id: "cat-salade-lentilles-oeufs-carottes",
    name: "Salade Rustique Lentilles Vertes, Œufs Durs & Noix",
    description: "Lunchbox froide ultra-complète, riche en fer, folates et Oméga-3.",
    mealType: "lunch",
    prepMinutes: 10,
    servings: 1,
    tags: ["Végétarien", "Lunchbox", "Fibres"],
    steps: [
      "Mélange les lentilles vertes cuites avec les carottes râpées et tomates.",
      "Ajoute 2 œufs durs coupés en quartiers, les noix et un filet d'huile d'olive.",
    ],
    ingredients: [
      { ciqualId: "20505", grams: 200 },
      { ciqualId: "22000", grams: 120 },
      { ciqualId: "20009", grams: 90 },
      { ciqualId: "20047", grams: 90 },
      { ciqualId: "15005", grams: 20 },
      { ciqualId: "17270", grams: 8 },
    ],
  }),
  makeCatalogRecipe({
    id: "cat-cabillaud-pommes-terre-haricots",
    name: "Assiette Nordique Cabillaud, Pommes de Terre & Haricots",
    description: "Très rassasiant pour moins de 430 kcal : parfait en déficit calorique.",
    mealType: "lunch",
    prepMinutes: 18,
    servings: 1,
    tags: ["Sèche", "Léger", "Riche en protéines"],
    steps: [
      "Cuis pommes de terre et haricots verts à la vapeur.",
      "Ajoute le dos de cabillaud 8 min avant la fin et arrose d'huile d'olive citronnée.",
    ],
    ingredients: [
      { ciqualId: "26009", grams: 180 },
      { ciqualId: "4003", grams: 220 },
      { ciqualId: "20061", grams: 160 },
      { ciqualId: "17270", grams: 10 },
    ],
  }),
  makeCatalogRecipe({
    id: "cat-boeuf-quinoa-courgette-tomate",
    name: "Poêlée Méditerranéenne Bœuf 5%, Quinoa & Courgette",
    description: "Savoureux, équilibré et riche en zinc + magnésium.",
    mealType: "lunch",
    prepMinutes: 16,
    servings: 1,
    tags: ["Riche en protéines", "Énergie"],
    steps: [
      "Fais revenir le steak haché émietté avec courgettes et tomates en dés.",
      "Incorpore le quinoa cuit et laisse mijoter 3 min avec origan et huile d'olive.",
    ],
    ingredients: [
      { ciqualId: "6250", grams: 150 },
      { ciqualId: "9340", grams: 160 },
      { ciqualId: "20020", grams: 150 },
      { ciqualId: "20047", grams: 120 },
      { ciqualId: "17270", grams: 8 },
    ],
  }),
  makeCatalogRecipe({
    id: "cat-salade-poulet-avocat-concombre",
    name: "Grande Salade Low-Carb Poulet, Avocat & Concombre",
    description: "Faible en glucides, très riche en protéines et bons acides gras.",
    mealType: "lunch",
    prepMinutes: 10,
    servings: 1,
    tags: ["Low-carb", "Sèche", "Rapide"],
    steps: [
      "Tranche le blanc de poulet grillé sur un lit d'épinards, concombre et tomates.",
      "Ajoute l'avocat en lamelles, l'emmental en dés et un filet d'huile d'olive.",
    ],
    ingredients: [
      { ciqualId: "36005", grams: 180 },
      { ciqualId: "13004", grams: 90 },
      { ciqualId: "20019", grams: 120 },
      { ciqualId: "20047", grams: 120 },
      { ciqualId: "20059", grams: 70 },
      { ciqualId: "12115", grams: 20 },
      { ciqualId: "17270", grams: 8 },
    ],
  }),

  // =========================================================================
  // DÎNERS (12)
  // =========================================================================
  makeCatalogRecipe({
    id: "cat-saumon-patate-douce-brocoli",
    name: "Pavé de Saumon, Patate Douce & Haricots Verts",
    description: "Champion des Oméga-3 et de la Vitamine D pour une récupération optimale.",
    mealType: "dinner",
    prepMinutes: 18,
    servings: 1,
    tags: ["Oméga-3", "Riche en protéines", "Santé"],
    steps: [
      "Cuis le pavé de saumon au four 14 min à 180°C avec citron, thym et aneth.",
      "Accompagne de cubes de patate douce rôtis et d'haricots verts croquants.",
    ],
    ingredients: [
      { ciqualId: "26036", grams: 150 },
      { ciqualId: "4101", grams: 180 },
      { ciqualId: "20061", grams: 160 },
    ],
  }),
  makeCatalogRecipe({
    id: "cat-cabillaud-riz-complet-courgette",
    name: "Dos de Cabillaud, Riz Complet & Courgettes",
    description: "Dîner léger, très digeste, riche en iode et protéines maigres.",
    mealType: "dinner",
    prepMinutes: 15,
    servings: 1,
    tags: ["Sèche", "Léger", "Riche en protéines"],
    steps: [
      "Fais poêler les courgettes en rondelles avec huile d'olive et herbes de Provence.",
      "Cuis le cabillaud 8 min à la vapeur ou en papillote et sers avec le riz complet.",
    ],
    ingredients: [
      { ciqualId: "26009", grams: 170 },
      { ciqualId: "9102", grams: 150 },
      { ciqualId: "20020", grams: 180 },
      { ciqualId: "17270", grams: 8 },
    ],
  }),
  makeCatalogRecipe({
    id: "cat-pates-completes-dinde-tomate",
    name: "Pâtes Complètes, Escalope de Dinde & Tomates",
    description: "Réconfortant et riche en protéines maigres après une séance de sport.",
    mealType: "dinner",
    prepMinutes: 15,
    servings: 1,
    tags: ["Riche en protéines", "Post-sport"],
    steps: [
      "Fais revenir l'escalope de dinde émincée avec les tomates concassées et basilic.",
      "Mélange directement avec les pâtes complètes al dente et l'emmental râpé.",
    ],
    ingredients: [
      { ciqualId: "9811", grams: 180 },
      { ciqualId: "36301", grams: 150 },
      { ciqualId: "20047", grams: 140 },
      { ciqualId: "12115", grams: 20 },
      { ciqualId: "17270", grams: 6 },
    ],
  }),
  makeCatalogRecipe({
    id: "cat-poelee-pois-chiches-epinards-oeufs",
    name: "Poêlée Pois Chiches, Épinards & Œufs au Plat",
    description: "Dîner végétarien rapide, économique et plein de fibres + folates.",
    mealType: "dinner",
    prepMinutes: 12,
    servings: 1,
    tags: ["Végétarien", "Rapide", "Fibres"],
    steps: [
      "Fais revenir les pois chiches égouttés avec cumin, paprika et huile d'olive.",
      "Ajoute les épinards puis casse 2 œufs dans la poêle et couvre 3 min.",
    ],
    ingredients: [
      { ciqualId: "20532", grams: 160 },
      { ciqualId: "20059", grams: 120 },
      { ciqualId: "22000", grams: 120 },
      { ciqualId: "17270", grams: 8 },
    ],
  }),
  makeCatalogRecipe({
    id: "cat-poulet-patate-douce-poivron",
    name: "Émincé de Poulet, Patate Douce & Poivrons Grillés",
    description: "Doux, coloré et bourré de Vitamine A et Vitamine C.",
    mealType: "dinner",
    prepMinutes: 18,
    servings: 1,
    tags: ["Riche en protéines", "Sèche"],
    steps: [
      "Rôtis la patate douce et les lamelles de poivron rouge avec un filet d'huile d'olive.",
      "Ajoute le poulet doré au curry doux et sers bien chaud.",
    ],
    ingredients: [
      { ciqualId: "36005", grams: 160 },
      { ciqualId: "4101", grams: 190 },
      { ciqualId: "20087", grams: 130 },
      { ciqualId: "17270", grams: 8 },
    ],
  }),
  makeCatalogRecipe({
    id: "cat-thon-pommes-terre-tomate-oeuf",
    name: "Salade Niçoise Fitness Thon, Œuf & Pommes de Terre",
    description: "Fraîche, équilibrée et excellente source de sélénium et vitamine B12.",
    mealType: "dinner",
    prepMinutes: 12,
    servings: 1,
    tags: ["Riche en protéines", "Rapide", "Léger"],
    steps: [
      "Dispose les pommes de terre tièdes, les haricots verts et les tomates.",
      "Ajoute le thon au naturel, un œuf dur et un filet d'huile d'olive.",
    ],
    ingredients: [
      { ciqualId: "26053", grams: 130 },
      { ciqualId: "4003", grams: 180 },
      { ciqualId: "20061", grams: 120 },
      { ciqualId: "20047", grams: 100 },
      { ciqualId: "22000", grams: 60 },
      { ciqualId: "17270", grams: 8 },
    ],
  }),
  makeCatalogRecipe({
    id: "cat-tofu-brocoli-riz-basmati",
    name: "Sauté Asiatique Tofu Croustillant, Brocoli & Riz",
    description: "100% végétal, riche en calcium, magnésium et protéines complètes.",
    mealType: "dinner",
    prepMinutes: 15,
    servings: 1,
    tags: ["Végétarien", "Végan", "Rapide"],
    steps: [
      "Fais griller le tofu ferme en cubes jusqu'à ce qu'il soit bien doré.",
      "Ajoute brocoli vapeur, carottes émincées et riz basmati avec un trait de sauce soja.",
    ],
    ingredients: [
      { ciqualId: "20904", grams: 160 },
      { ciqualId: "20057", grams: 160 },
      { ciqualId: "20009", grams: 80 },
      { ciqualId: "9104", grams: 150 },
      { ciqualId: "17270", grams: 8 },
    ],
  }),
  makeCatalogRecipe({
    id: "cat-saumon-quinoa-epinards",
    name: "Saumon Citronné, Quinoa & Tombée d'Épinards",
    description: "Dîner anti-inflammatoire riche en Oméga-3, magnésium et fer.",
    mealType: "dinner",
    prepMinutes: 15,
    servings: 1,
    tags: ["Oméga-3", "Santé", "Riche en protéines"],
    steps: [
      "Cuis le pavé de saumon à la poêle côté peau 5 min puis 3 min côté chair.",
      "Fais tomber les épinards avec une goutte d'huile d'olive et sers avec le quinoa chaud.",
    ],
    ingredients: [
      { ciqualId: "26036", grams: 150 },
      { ciqualId: "9340", grams: 150 },
      { ciqualId: "20059", grams: 130 },
      { ciqualId: "17270", grams: 5 },
    ],
  }),
  makeCatalogRecipe({
    id: "cat-dinde-haricots-pommes-terre",
    name: "Escalope de Dinde aux Herbes, Haricots & Pommes de Terre",
    description: "Ultra-maigre, haute satiété, idéal pour finir la journée en déficit.",
    mealType: "dinner",
    prepMinutes: 16,
    servings: 1,
    tags: ["Sèche", "Léger", "Riche en protéines"],
    steps: [
      "Grille l'escalope de dinde avec thym et romarin.",
      "Sers avec pommes de terre vapeur, haricots verts et filet d'huile d'olive.",
    ],
    ingredients: [
      { ciqualId: "36301", grams: 170 },
      { ciqualId: "4003", grams: 200 },
      { ciqualId: "20061", grams: 160 },
      { ciqualId: "17270", grams: 8 },
    ],
  }),
  makeCatalogRecipe({
    id: "cat-dhal-lentilles-carottes-riz",
    name: "Bol Épicé Lentilles Vertes, Carottes & Riz Complet",
    description: "Dîner végétal réconfortant, très riche en fibres et minéraux.",
    mealType: "dinner",
    prepMinutes: 18,
    servings: 1,
    tags: ["Végétarien", "Végan", "Fibres"],
    steps: [
      "Fais mijoter lentilles cuites, carottes en rondelles et tomates avec curcuma et cumin.",
      "Sers avec le riz complet et un filet d'huile d'olive.",
    ],
    ingredients: [
      { ciqualId: "20505", grams: 200 },
      { ciqualId: "20009", grams: 100 },
      { ciqualId: "20047", grams: 100 },
      { ciqualId: "9102", grams: 130 },
      { ciqualId: "17270", grams: 8 },
    ],
  }),
  makeCatalogRecipe({
    id: "cat-omelette-courgette-pommes-terre",
    name: "Tortilla Légère Pommes de Terre, Courgette & Œufs",
    description: "Prête en 15 min dans une seule poêle, parfaite le soir.",
    mealType: "dinner",
    prepMinutes: 15,
    servings: 1,
    tags: ["Végétarien", "Rapide"],
    steps: [
      "Fais dorer les courgettes et pommes de terre cuites en fines rondelles.",
      "Verse les œufs + blancs battus, laisse prendre à feu doux et retourne.",
    ],
    ingredients: [
      { ciqualId: "22000", grams: 120 },
      { ciqualId: "22001", grams: 100 },
      { ciqualId: "4003", grams: 160 },
      { ciqualId: "20020", grams: 150 },
      { ciqualId: "17270", grams: 8 },
    ],
  }),
  makeCatalogRecipe({
    id: "cat-boeuf-brocoli-riz-complet",
    name: "Bœuf 5% Sauté, Brocoli Croquant & Riz Complet",
    description: "Riche en protéines, fer et magnésium pour bien récupérer la nuit.",
    mealType: "dinner",
    prepMinutes: 14,
    servings: 1,
    tags: ["Riche en protéines", "Post-sport"],
    steps: [
      "Saisis le bœuf haché 5% avec ail et poivre noir.",
      "Ajoute le brocoli vapeur et le riz complet, fais sauter 2 min avec l'huile d'olive.",
    ],
    ingredients: [
      { ciqualId: "6250", grams: 160 },
      { ciqualId: "20057", grams: 170 },
      { ciqualId: "9102", grams: 150 },
      { ciqualId: "17270", grams: 8 },
    ],
  }),

  // =========================================================================
  // COLLATIONS (9)
  // =========================================================================
  makeCatalogRecipe({
    id: "cat-snack-skyr-fraises-chocolat",
    name: "Skyr, Fraises, Kiwi, Amandes & Chocolat 85%",
    description: "Collation gourmande riche en protéines, vitamine C et magnésium.",
    mealType: "snack",
    prepMinutes: 2,
    servings: 1,
    tags: ["Riche en protéines", "Rapide", "Végétarien"],
    steps: [
      "Verse le skyr dans un bol avec les fraises et le kiwi en tranches.",
      "Ajoute les amandes entières et 2 carrés de chocolat noir 85%.",
    ],
    ingredients: [
      { ciqualId: "19585", grams: 150 },
      { ciqualId: "13014", grams: 80 },
      { ciqualId: "13021", grams: 75 },
      { ciqualId: "15000", grams: 15 },
      { ciqualId: "31005", grams: 15 },
    ],
  }),
  makeCatalogRecipe({
    id: "cat-snack-pomme-amandes",
    name: "Pomme Croquante & Poignée d'Amandes",
    description: "Collation anti-fringale riche en fibres, magnésium et vitamine E.",
    mealType: "snack",
    prepMinutes: 1,
    servings: 1,
    tags: ["Rapide", "Sèche", "Végétarien"],
    steps: ["Croque la pomme avec la peau accompagnée de 25 g d'amandes nature."],
    ingredients: [
      { ciqualId: "13050", grams: 150 },
      { ciqualId: "15000", grams: 25 },
    ],
  }),
  makeCatalogRecipe({
    id: "cat-snack-shaker-whey-banane",
    name: "Shaker Whey Isolate & Banane",
    description: "Collation post-entraînement express : 27 g de protéines en 1 minute.",
    mealType: "snack",
    prepMinutes: 1,
    servings: 1,
    tags: ["Riche en protéines", "Post-sport", "Rapide"],
    steps: ["Mélange 30 g de whey dans 250 ml d'eau froide et mange la banane."],
    ingredients: [
      { ciqualId: "99001", grams: 30 },
      { ciqualId: "13005", grams: 120 },
    ],
  }),
  makeCatalogRecipe({
    id: "cat-snack-kiwi-noix",
    name: "Duo Kiwis & Cerneaux de Noix",
    description: "Boost de Vitamine C et d'Oméga-3 végétaux en 2 minutes.",
    mealType: "snack",
    prepMinutes: 2,
    servings: 1,
    tags: ["Oméga-3", "Rapide", "Végétarien"],
    steps: ["Coupe 2 kiwis et déguste avec une poignée de noix."],
    ingredients: [
      { ciqualId: "13021", grams: 150 },
      { ciqualId: "15005", grams: 25 },
    ],
  }),
  makeCatalogRecipe({
    id: "cat-snack-fromage-blanc-myrtilles",
    name: "Fromage Blanc 0% & Myrtilles Antioxydantes",
    description: "Moins de 150 kcal et 16 g de protéines : idéal en sèche.",
    mealType: "snack",
    prepMinutes: 2,
    servings: 1,
    tags: ["Sèche", "Riche en protéines", "Rapide"],
    steps: ["Mélange le fromage blanc 0% avec les myrtilles fraîches."],
    ingredients: [
      { ciqualId: "19593", grams: 200 },
      { ciqualId: "13028", grams: 90 },
    ],
  }),
  makeCatalogRecipe({
    id: "cat-snack-banane-peanut-butter",
    name: "Banane Tranchée & Beurre de Cacahuète 100%",
    description: "Énergie longue durée avant une séance de sport.",
    mealType: "snack",
    prepMinutes: 2,
    servings: 1,
    tags: ["Énergie", "Rapide", "Végan"],
    steps: ["Coupe la banane en rondelles et nappe de beurre de cacahuète 100%."],
    ingredients: [
      { ciqualId: "13005", grams: 120 },
      { ciqualId: "15201", grams: 20 },
    ],
  }),
  makeCatalogRecipe({
    id: "cat-snack-oeufs-durs-carottes",
    name: "Collation Salée : 2 Œufs Durs & Bâtonnets de Carotte",
    description: "Zéro sucre, 15 g de protéines et Vitamine A à emporter partout.",
    mealType: "snack",
    prepMinutes: 3,
    servings: 1,
    tags: ["Salé", "Low-carb", "Sèche"],
    steps: ["Déguste 2 œufs durs avec une pincée de sel et des bâtonnets de carotte crue."],
    ingredients: [
      { ciqualId: "22000", grams: 120 },
      { ciqualId: "20009", grams: 100 },
    ],
  }),
  makeCatalogRecipe({
    id: "cat-snack-orange-chocolat-amandes",
    name: "Orange Fraîche, Chocolat Noir 85% & Amandes",
    description: "Pause gourmande riche en magnésium, fer et Vitamine C.",
    mealType: "snack",
    prepMinutes: 2,
    servings: 1,
    tags: ["Gourmand", "Rapide", "Végan"],
    steps: ["Pèle l'orange en quartiers et savoure avec 2 carrés de chocolat 85% et les amandes."],
    ingredients: [
      { ciqualId: "13034", grams: 150 },
      { ciqualId: "31005", grams: 15 },
      { ciqualId: "15000", grams: 15 },
    ],
  }),
  makeCatalogRecipe({
    id: "cat-snack-yaourt-grec-pomme",
    name: "Yaourt Grec, Dés de Pomme & Cannelle",
    description: "Onctueux, rassasiant et prêt en 2 minutes.",
    mealType: "snack",
    prepMinutes: 2,
    servings: 1,
    tags: ["Rapide", "Végétarien"],
    steps: ["Coupe la pomme en petits cubes dans le yaourt grec et saupoudre de cannelle."],
    ingredients: [
      { ciqualId: "19594", grams: 150 },
      { ciqualId: "13050", grams: 120 },
    ],
  }),
  ...EXTRA_CATALOG_SEEDS.map(makeCatalogRecipe),
];

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function dayIndexFromIso(isoDate: string): number {
  const [y, m, d] = (isoDate || "2026-12-07").split("-").map(Number);
  const utcDays = Math.floor(
    Date.UTC(y || 2026, (m || 12) - 1, d || 7) / 86_400_000,
  );
  // Calibré pour qu'au 2026-12-07 (index 0) les 4 plats correspondent exactement aux 4 photos studio initiales
  const anchorDays = Math.floor(Date.UTC(2026, 11, 7) / 86_400_000);
  const diff = utcDays - anchorDays;
  return ((diff % 10000) + 10000) % 10000;
}

function hashAccountSeed(seed: string): number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * Sélectionne automatiquement 4 repas équilibrés pour la journée
 * (1 Petit-déj, 1 Déjeuner, 1 Dîner, 1 Collation) parmi les recettes du catalogue
 * ET les recettes publiées par la communauté.
 * Différent pour chaque compte (`accountSeed`), fixe toute la journée et change à minuit.
 */
export function getDailySuggestedRecipes(
  isoDate: string,
  communityRecipes: CatalogRecipe[] = [],
  accountSeed?: string | null,
): CatalogRecipe[] {
  const dayIdx = dayIndexFromIso(isoDate);
  const mealOrder: MealType[] = ["breakfast", "lunch", "dinner", "snack"];
  const allRecipes = [...RECIPES_CATALOG, ...communityRecipes];
  const seedHash = accountSeed ? hashAccountSeed(accountSeed) : 0;

  return mealOrder
    .map((mealType, slotIndex) => {
      const pool = allRecipes.filter((r) => r.mealType === mealType);
      if (pool.length === 0) return null;
      const accountOffset = accountSeed
        ? (seedHash + slotIndex * 131) % pool.length
        : 0;
      return pool[(dayIdx + accountOffset) % pool.length];
    })
    .filter((item): item is CatalogRecipe => item !== null);
}

/**
 * Recherche des recettes dans le catalogue + recettes communautaires
 * par nom, ingrédient, tag ou type de repas.
 */
export function searchCatalogRecipes(
  query: string,
  mealFilter: MealType | "all" = "all",
  tagFilter: string = "all",
  communityRecipes: CatalogRecipe[] = [],
): CatalogRecipe[] {
  const trimmed = query.trim();
  const tokens = trimmed
    ? normalizeText(trimmed).split(/\s+/).filter(Boolean)
    : [];

  const allRecipes = [...communityRecipes, ...RECIPES_CATALOG];

  return allRecipes.filter((recipe) => {
    if (mealFilter !== "all" && recipe.mealType !== mealFilter) return false;
    if (
      tagFilter !== "all" &&
      !recipe.tags.some((t) => normalizeText(t) === normalizeText(tagFilter))
    ) {
      return false;
    }
    if (tokens.length === 0) return true;

    const ingredientsText = recipe.ingredients
      .map((i) => i.food.name)
      .join(" ");
    const haystack = normalizeText(
      `${recipe.name} ${recipe.description ?? ""} ${recipe.authorName ?? ""} ${recipe.tags.join(" ")} ${ingredientsText}`,
    );

    return tokens.every((token) => haystack.includes(token));
  });
}
