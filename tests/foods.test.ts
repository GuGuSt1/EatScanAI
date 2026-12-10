import { describe, expect, it } from "vitest";
import {
  CIQUAL_CATALOG,
  FASTFOOD_CATALOG,
  SUPERMARKET_CATALOG,
  mapOpenFoodFactsProduct,
  searchCiqualCatalog,
  searchFastFoodCatalog,
  searchSupermarketCatalog,
} from "@/modules/foods";
import { scaleNutrition } from "@/modules/nutrition";

describe("Module Foods — Ciqual & Open Food Facts", () => {
  it("trouve les aliments Ciqual sans sensibilité aux accents", () => {
    const results = searchCiqualCatalog("oeuf");
    expect(results.length).toBeGreaterThan(0);
    expect(results.some((f) => f.name.toLowerCase().includes("œuf"))).toBe(true);

    const chicken = searchCiqualCatalog("poulet");
    expect(chicken[0]?.name).toContain("poulet");
    expect(CIQUAL_CATALOG.length).toBeGreaterThanOrEqual(35);
  });

  it("mappe proprement un produit Open Food Facts et convertit les unités (g -> mg / µg)", () => {
    const mapped = mapOpenFoodFactsProduct({
      code: "3017620422003",
      product_name_fr: "Pâte à tartiner noisettes",
      brands: "Ferrero, Nutella",
      serving_quantity: 15,
      serving_size: "15 g",
      nutriscore_grade: "e",
      nutriments: {
        "energy-kcal_100g": 539,
        proteins_100g: 6.3,
        carbohydrates_100g: 57.5,
        sugars_100g: 56.3,
        fat_100g: 30.9,
        "saturated-fat_100g": 10.6,
        salt_100g: 0.107, // -> 43 mg sodium
        calcium_100g: 0.16, // -> 160 mg
        "vitamin-d_100g": 0.000005, // -> 5 µg
      },
    });

    expect(mapped).not.toBeNull();
    expect(mapped?.id).toBe("off:3017620422003");
    expect(mapped?.brand).toBe("Ferrero");
    expect(mapped?.defaultServingGrams).toBe(15);
    expect(mapped?.nutriScore).toBe("E");
    expect(mapped?.nutritionPer100g.calories).toBe(539);
    expect(mapped?.nutritionPer100g.sodium).toBe(43);
    expect(mapped?.nutritionPer100g.calcium).toBe(160);
    expect(mapped?.nutritionPer100g.vitaminD).toBe(5);
  });

  it("ignore les produits Open Food Facts sans nom", () => {
    expect(mapOpenFoodFactsProduct({ code: "123" })).toBeNull();
  });

  it("trouve les produits fast-food & resto et restitue exactement les valeurs par portion", () => {
    expect(FASTFOOD_CATALOG.length).toBeGreaterThanOrEqual(30);

    const bigMac = searchFastFoodCatalog("big mac")[0];
    expect(bigMac).toBeDefined();
    expect(bigMac.brand).toBe("McDonald's");
    expect(bigMac.defaultServingGrams).toBe(219);

    const oneBigMac = scaleNutrition(
      bigMac.nutritionPer100g,
      bigMac.defaultServingGrams,
    );
    expect(oneBigMac.calories).toBe(509);
    expect(oneBigMac.protein).toBe(27);

    expect(searchFastFoodCatalog("kebab").length).toBeGreaterThan(0);
    expect(searchFastFoodCatalog("tacos").length).toBeGreaterThan(0);
    expect(searchFastFoodCatalog("whopper").length).toBeGreaterThan(0);
    expect(searchFastFoodCatalog("giant").length).toBeGreaterThan(0);
    expect(searchFastFoodCatalog("big tasty").length).toBeGreaterThan(0);
    expect(searchFastFoodCatalog("pokawa").length).toBeGreaterThan(0);
    expect(searchFastFoodCatalog("croque-monsieur").length).toBeGreaterThan(0);
  });

  it("couvre largement Ciqual, Fast-food et Supermarché France sans doublon d'ID", () => {
    expect(CIQUAL_CATALOG.length).toBeGreaterThanOrEqual(100);
    expect(FASTFOOD_CATALOG.length).toBeGreaterThanOrEqual(85);
    expect(SUPERMARKET_CATALOG.length).toBeGreaterThanOrEqual(75);

    const allFoods = [
      ...CIQUAL_CATALOG,
      ...FASTFOOD_CATALOG,
      ...SUPERMARKET_CATALOG,
    ];
    const ids = new Set(allFoods.map((f) => f.id));
    expect(ids.size).toBe(allFoods.length);

    for (const food of allFoods) {
      expect(food.defaultServingGrams).toBeGreaterThan(0);
      expect(food.nutritionPer100g.calories).toBeGreaterThanOrEqual(0);
      expect(food.nutritionPer100g.protein).toBeGreaterThanOrEqual(0);
      expect(food.nutritionPer100g.carbs).toBeGreaterThanOrEqual(0);
      expect(food.nutritionPer100g.fat).toBeGreaterThanOrEqual(0);
    }

    expect(searchCiqualCatalog("crevettes").length).toBeGreaterThan(0);
    expect(searchCiqualCatalog("houmous").length).toBeGreaterThan(0);
    expect(searchCiqualCatalog("comte").length).toBeGreaterThan(0);

    expect(searchSupermarketCatalog("hipro").length).toBeGreaterThan(0);
    expect(searchSupermarketCatalog("nutella").length).toBeGreaterThan(0);
    expect(searchSupermarketCatalog("fleury michon").length).toBeGreaterThan(0);
    expect(searchSupermarketCatalog("monster").length).toBeGreaterThan(0);
    expect(searchSupermarketCatalog("kinder").length).toBeGreaterThan(0);
  });
});
