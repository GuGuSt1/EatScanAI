import { describe, expect, it } from "vitest";
import {
  NUTRIENT_CATALOG,
  NUTRIENT_KEYS,
  computeBmr,
  computeDailyReferencePercentages,
  computeMacroDistribution,
  computeRecipeNutritionPer100g,
  computeRecommendedWaterMl,
  computeTdee,
  scaleNutrition,
  sumNutrition,
} from "@/modules/nutrition";

describe("Moteur de calcul nutritionnel (src/modules/nutrition)", () => {
  it("expose un catalogue complet cohérent avec NUTRIENT_KEYS", () => {
    expect(NUTRIENT_KEYS.length).toBe(38);
    for (const key of NUTRIENT_KEYS) {
      expect(NUTRIENT_CATALOG[key]).toBeDefined();
      expect(NUTRIENT_CATALOG[key].key).toBe(key);
    }
  });

  it("met à l'échelle un aliment pour 100g vers n'importe quelle quantité", () => {
    const salmonPer100g = {
      calories: 208,
      protein: 20.4,
      carbs: 0,
      fat: 13.4,
      omega3: 2.26,
      vitaminD: 11.1,
      vitaminB12: 3.18,
      sodium: 59,
      vitaminC: null,
    };

    const portion150g = scaleNutrition(salmonPer100g, 150);

    expect(portion150g.calories).toBe(312);
    expect(portion150g.protein).toBe(30.6);
    expect(portion150g.fat).toBe(20.1);
    expect(portion150g.omega3).toBe(3.39);
    expect(portion150g.vitaminD).toBe(16.7);
    expect(portion150g.vitaminB12).toBe(4.77);
    expect(portion150g.sodium).toBe(89);
    expect(portion150g.vitaminC).toBe(0);
  });

  it("rejette les quantités négatives", () => {
    expect(() => scaleNutrition({ calories: 100 }, -10)).toThrow(RangeError);
  });

  it("agrège proprement plusieurs aliments sur une journée", () => {
    const breakfast = scaleNutrition(
      { calories: 389, protein: 16.9, carbs: 66.3, fat: 6.9, fiber: 10.6, iron: 4.7 },
      80,
    );
    const lunch = scaleNutrition(
      { calories: 165, protein: 31, carbs: 0, fat: 3.6, sodium: 74, iron: 1.0 },
      180,
    );

    const daily = sumNutrition([breakfast, lunch]);

    expect(daily.calories).toBe(608);
    expect(daily.protein).toBe(69.3);
    expect(daily.carbs).toBe(53);
    expect(daily.fat).toBe(12);
    expect(daily.fiber).toBe(8.5);
    expect(daily.iron).toBe(5.6);
    expect(daily.sodium).toBe(133);
  });

  it("calcule la répartition énergétique des macronutriments", () => {
    const dist = computeMacroDistribution({
      protein: 100, // 400 kcal (20%)
      carbs: 250, // 1000 kcal (50%)
      fat: 66.67, // ~600 kcal (30%)
      alcohol: 0,
    });

    expect(dist.calculatedKcal).toBe(2000);
    expect(dist.proteinPct).toBe(20);
    expect(dist.carbsPct).toBe(50);
    expect(dist.fatPct).toBe(30);
    expect(dist.alcoholPct).toBe(0);
  });

  it("calcule les pourcentages des VNR avec support des objectifs personnalisés", () => {
    const totals = sumNutrition([
      {
        calories: 1500,
        vitaminC: 55,
        iron: 11,
        starch: 40,
      },
    ]);

    const pcts = computeDailyReferencePercentages(totals, {
      calories: 2500,
    });

    expect(pcts.calories).toBe(60); // 1500 / 2500
    expect(pcts.vitaminC).toBe(50); // 55 / 110 (VNR par défaut)
    expect(pcts.iron).toBe(100); // 11 / 11
    expect(pcts.starch).toBeNull(); // pas de VNR définie
  });

  it("calcule le profil pour 100g d'une recette avec ajustement du poids cuit", () => {
    const result = computeRecipeNutritionPer100g(
      [
        {
          nutritionPer100g: { calories: 350, protein: 12, carbs: 72, fat: 1.5 },
          quantityGrams: 100, // pâtes crues
        },
        {
          nutritionPer100g: { calories: 884, fat: 100 },
          quantityGrams: 10, // huile d'olive
        },
      ],
      250, // poids après cuisson (les pâtes absorbent de l'eau)
    );

    expect(result.rawWeightGrams).toBe(110);
    expect(result.effectiveWeightGrams).toBe(250);
    expect(result.totalNutrition.calories).toBe(438);
    expect(result.per100g.calories).toBe(175); // 438 / 2.5 = 175.2 -> 175
    expect(result.per100g.protein).toBe(4.8); // 12 / 2.5
  });

  it("calcule BMR, TDEE et hydratation recommandée", () => {
    const bmr = computeBmr({
      sex: "male",
      weightKg: 75,
      heightCm: 180,
      ageYears: 30,
    });
    expect(bmr).toBe(1730);
    expect(computeTdee(bmr, "moderate")).toBe(2682);
    expect(computeRecommendedWaterMl(75, "moderate")).toBe(3150);
  });
});
