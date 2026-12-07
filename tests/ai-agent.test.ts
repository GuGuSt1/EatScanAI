import { describe, expect, it } from "vitest";
import {
  buildLocalRuleBasedIntel,
  detectMissingNutrients,
  mergeOnlyMissingNutrients,
  normalizeExistingNutrition,
} from "@/modules/ai-agent";

describe("Agent d'Enrichissement Nutritionnel (src/modules/ai-agent)", () => {
  it("détecte les nutriments manquants et ne remplace jamais les valeurs déjà vérifiées", () => {
    const existing = normalizeExistingNutrition({
      calories: 509,
      protein: 27,
      sodium: 920,
    });

    const missing = detectMissingNutrients(existing);
    expect(missing).not.toContain("calories");
    expect(missing).not.toContain("protein");
    expect(missing).toContain("vitaminD");
    expect(missing).toContain("iron");

    const { merged, newlyFilled } = mergeOnlyMissingNutrients(existing, {
      calories: 999, // ne doit PAS écraser 509
      vitaminD: 1.5,
      iron: 3.8,
    });

    expect(merged.calories).toBe(509);
    expect(merged.vitaminD).toBe(1.5);
    expect(merged.iron).toBe(3.8);
    expect(newlyFilled).toEqual(["iron", "vitaminD"]);
  });

  it("génère une fiche diététique cohérente en mode local sans clé API", () => {
    const chicken = normalizeExistingNutrition({
      calories: 165,
      protein: 31,
      carbs: 0,
      sugars: 0,
      fiber: 0,
      fat: 3.6,
      saturatedFat: 1.0,
      sodium: 74,
    });

    const intel = buildLocalRuleBasedIntel(
      {
        foodId: "ciqual:36005",
        name: "Blanc de poulet, cuit",
        baseUnit: "g",
        quantityGrams: 150,
      },
      chicken,
      0,
      ["Audit initial"],
    );

    expect(intel.engine).toBe("local");
    expect(intel.dietScore).toBeGreaterThanOrEqual(7.5);
    expect(intel.satietyIndex).toBe("high");
    expect(intel.novaGroup).toBe(1);
    expect(intel.strengths.some((s) => s.includes("protéines"))).toBe(true);
    expect(intel.summary).not.toContain("GEMINI_API_KEY");
  });

  it("détecte les boissons alcoolisées (ex. Poliakov) et attribue un score bas sans conseil trompeur", () => {
    const vodka = normalizeExistingNutrition({
      calories: 207,
      protein: 0,
      carbs: 0,
      fat: 0,
    });

    const intel = buildLocalRuleBasedIntel(
      {
        foodId: "off:3147690060553",
        name: "Poliakov",
        baseUnit: "g",
        quantityGrams: 100,
      },
      vodka,
      0,
      ["Audit initial"],
    );

    expect(intel.dietScore).toBeLessThanOrEqual(2);
    expect(intel.satietyIndex).toBe("low");
    expect(intel.strengths).toHaveLength(0);
    expect(intel.warnings.length).toBeGreaterThan(0);
    expect(intel.summary).not.toContain("GEMINI_API_KEY");
  });
});
