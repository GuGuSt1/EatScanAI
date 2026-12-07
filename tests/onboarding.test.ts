import { describe, expect, it } from "vitest";
import {
  DEFAULT_ONBOARDING_INPUT,
  computePersonalizedPlan,
} from "@/modules/onboarding";

describe("Moteur morphologique & objectifs (src/modules/onboarding)", () => {
  it("utilise Katch-McArdle quand la masse grasse est estimée et Mifflin-St Jeor sinon", () => {
    const withBf = computePersonalizedPlan({
      ...DEFAULT_ONBOARDING_INPUT,
      bodyFatBracket: "lean",
    });
    expect(withBf.formulaUsed).toBe("Katch-McArdle (masse maigre)");
    expect(withBf.goals.mode).toBe("deficit");
    expect(withBf.estimatedWeeksToGoal).toBeGreaterThan(0);

    const withoutBf = computePersonalizedPlan({
      ...DEFAULT_ONBOARDING_INPUT,
      bodyFatBracket: "unknown",
    });
    expect(withoutBf.formulaUsed).toBe("Mifflin-St Jeor");
  });

  it("ajuste les glucides/lipides selon la morphologie (ectomorphe vs endomorphe)", () => {
    const ecto = computePersonalizedPlan({
      ...DEFAULT_ONBOARDING_INPUT,
      somatotype: "ectomorph",
    });
    const endo = computePersonalizedPlan({
      ...DEFAULT_ONBOARDING_INPUT,
      somatotype: "endomorph",
    });

    expect(ecto.goals.targetCarbsG).toBeGreaterThan(endo.goals.targetCarbsG);
    expect(endo.goals.targetFatG).toBeGreaterThan(ecto.goals.targetFatG);
  });

  it("détecte les micronutriments prioritaires selon le profil (femme, végan, stress)", () => {
    const plan = computePersonalizedPlan({
      ...DEFAULT_ONBOARDING_INPUT,
      sex: "female",
      ageYears: 26,
      weightKg: 60,
      targetWeightKg: 57,
      dietaryPreferences: ["vegan"],
      stressLevel: "high",
      sleepQuality: "poor",
    });

    const keys = plan.priorityMicronutrients.map((m) => m.key);
    expect(keys).toContain("iron");
    expect(keys).toContain("vitaminB12");
    expect(keys).toContain("magnesium");
  });
});
