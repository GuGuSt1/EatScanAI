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
  });
});
