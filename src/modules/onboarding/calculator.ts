import {
  computeBmr,
  computeRecommendedWaterMl,
  type ActivityLevel,
  type NutrientKey,
} from "@/modules/nutrition";
import type {
  BodyFatBracket,
  ComputedNutritionPlan,
  DailyNeatLevel,
  OnboardingProfileInput,
  PriorityMicronutrient,
} from "./types";

const BODY_FAT_MIDPOINTS: Record<
  Exclude<BodyFatBracket, "unknown">,
  { male: number; female: number }
> = {
  very_lean: { male: 10, female: 17 },
  lean: { male: 15, female: 22 },
  average: { male: 21, female: 28 },
  above_avg: { male: 28, female: 35 },
  high: { male: 35, female: 42 },
};

const NEAT_MULTIPLIERS: Record<DailyNeatLevel, number> = {
  desk: 1.2,
  mixed: 1.32,
  physical: 1.48,
};

function getBmiCategory(bmi: number): string {
  if (bmi < 18.5) return "Insuffisance pondérale";
  if (bmi < 25) return "Corpulence normale";
  if (bmi < 30) return "Surpoids";
  return "Obésité";
}

function mapToActivityLevel(
  neat: DailyNeatLevel,
  sessions: number,
): ActivityLevel {
  const score =
    (neat === "desk" ? 0 : neat === "mixed" ? 1 : 2) +
    (sessions === 0 ? 0 : sessions <= 2 ? 1 : sessions <= 4 ? 2 : 3);
  if (score <= 1) return "sedentary";
  if (score === 2) return "light";
  if (score === 3) return "moderate";
  if (score === 4) return "active";
  return "very_active";
}

/**
 * Moteur scientifique d'évaluation morphologique & nutritionnelle :
 * - Utilise Katch-McArdle (basé sur la masse maigre) si le taux de masse grasse est estimé,
 *   sinon Mifflin-St Jeor.
 * - Calibre le TDEE en combinant NEAT hors sport + fréquence & type d'entraînement.
 * - Adapte les macros (protéines, glucides, lipides, fibres) à l'objectif, la morphologie
 *   (ectomorphe / mésomorphe / endomorphe) et aux contraintes alimentaires (low-carb, végan...).
 * - Détermine les micronutriments prioritaires selon le profil (sport, stress, sommeil, sexe, régime).
 */
export function computePersonalizedPlan(
  input: OnboardingProfileInput,
): ComputedNutritionPlan {
  const weightKg = Math.max(35, Math.min(250, input.weightKg));
  const heightCm = Math.max(130, Math.min(230, input.heightCm));
  const ageYears = Math.max(14, Math.min(99, input.ageYears));
  const heightM = heightCm / 100;
  const bmi = Math.round((weightKg / (heightM * heightM)) * 10) / 10;

  // 1. Métabolisme de base (BMR)
  let bmr: number;
  let formulaUsed: ComputedNutritionPlan["formulaUsed"];
  let leanMassKg = weightKg * (input.sex === "male" ? 0.8 : 0.74);

  if (input.bodyFatBracket !== "unknown") {
    const bfPct = BODY_FAT_MIDPOINTS[input.bodyFatBracket][input.sex];
    leanMassKg = weightKg * (1 - bfPct / 100);
    bmr = Math.round(370 + 21.6 * leanMassKg);
    formulaUsed = "Katch-McArdle (masse maigre)";
  } else {
    bmr = computeBmr({
      sex: input.sex,
      weightKg,
      heightCm,
      ageYears,
    });
    formulaUsed = "Mifflin-St Jeor";
  }

  // 2. Dépense journalière (TDEE = BMR * NEAT + bonus entraînement)
  const baseTdee = bmr * NEAT_MULTIPLIERS[input.neatLevel];
  const kcalPerSession =
    input.trainingType === "cardio"
      ? 420
      : input.trainingType === "mixed"
        ? 380
        : input.trainingType === "strength"
          ? 320
          : 0;
  const dailyTrainingBonus = (input.trainingFrequency * kcalPerSession) / 7;
  const tdee = Math.round(baseTdee + dailyTrainingBonus);

  // 3. Delta calorique selon objectif & rythme
  let dailyCalorieDelta = 0;
  if (input.primaryGoal === "fat_loss") {
    const pct =
      input.pace === "gentle" ? -0.14 : input.pace === "ambitious" ? -0.24 : -0.19;
    dailyCalorieDelta = Math.round(tdee * pct);
  } else if (input.primaryGoal === "recomp") {
    dailyCalorieDelta = Math.round(tdee * -0.08);
  } else if (input.primaryGoal === "lean_bulk") {
    const pct =
      input.pace === "gentle" ? 0.08 : input.pace === "ambitious" ? 0.16 : 0.12;
    dailyCalorieDelta = Math.round(tdee * pct);
  } else if (input.primaryGoal === "performance") {
    dailyCalorieDelta = 100;
  }

  const minSafeCalories = input.sex === "male" ? 1450 : 1200;
  const targetCalories = Math.max(minSafeCalories, tdee + dailyCalorieDelta);
  const actualDelta = targetCalories - tdee;

  // 4. Protéines (basées sur poids / masse maigre + sport + déficit)
  let proteinFactor = 1.6;
  if (input.primaryGoal === "fat_loss" || input.primaryGoal === "recomp") {
    proteinFactor = 2.0;
  } else if (
    input.primaryGoal === "lean_bulk" ||
    input.primaryGoal === "performance"
  ) {
    proteinFactor = 1.9;
  }
  if (input.trainingType === "strength" || input.trainingType === "mixed") {
    proteinFactor += 0.1;
  }
  if (input.dietaryPreferences.includes("vegan")) {
    proteinFactor += 0.1; // légère marge pour digestibilité végétale
  }
  // En cas de surpoids important, on borne les protéines sur la masse maigre pour éviter des cibles irréalistes
  const referenceWeightForProtein =
    bmi >= 30 ? Math.min(weightKg, leanMassKg * 1.25) : weightKg;
  const targetProteinG = Math.round(referenceWeightForProtein * proteinFactor);
  const proteinPerKg = Math.round((targetProteinG / weightKg) * 10) / 10;

  // 5. Lipides & Glucides (adaptés à la morphologie + contrainte low-carb)
  const isLowCarb = input.dietaryPreferences.includes("low_carb");
  let fatRatio = 0.27;
  if (isLowCarb) {
    fatRatio = 0.45;
  } else if (input.somatotype === "ectomorph") {
    fatRatio = 0.24; // tolère mieux les glucides
  } else if (input.somatotype === "endomorph") {
    fatRatio = 0.31; // glucides plus modérés
  }

  const targetFatG = Math.max(
    Math.round(weightKg * 0.7),
    Math.round((targetCalories * fatRatio) / 9),
  );
  const remainingCarbsKcal = Math.max(
    160,
    targetCalories - targetProteinG * 4 - targetFatG * 9,
  );
  const targetCarbsG = Math.round(remainingCarbsKcal / 4);

  // Fibres : 14g / 1000 kcal (recommandation ANSES/EFSA)
  const targetFiberG = Math.max(25, Math.round((targetCalories / 1000) * 14));

  // Hydratation
  const activityLevel = mapToActivityLevel(
    input.neatLevel,
    input.trainingFrequency,
  );
  const targetWaterMl = computeRecommendedWaterMl(weightKg, activityLevel);

  // 6. Estimation du temps pour atteindre le poids cible (7700 kcal ≈ 1 kg)
  const weeklyWeightChangeKg =
    Math.round(((actualDelta * 7) / 7700) * 100) / 100;
  const weightDiff = input.targetWeightKg - weightKg;
  let estimatedWeeksToGoal: number | null = null;
  if (
    Math.abs(weightDiff) >= 0.5 &&
    Math.abs(weeklyWeightChangeKg) >= 0.05 &&
    Math.sign(weightDiff) === Math.sign(weeklyWeightChangeKg)
  ) {
    estimatedWeeksToGoal = Math.max(
      1,
      Math.round(Math.abs(weightDiff / weeklyWeightChangeKg)),
    );
  }

  // 7. Micronutriments prioritaires selon le profil
  const priorityMicronutrients: PriorityMicronutrient[] = [];
  const customNutrientTargets: Partial<Record<NutrientKey, number>> = {};

  if (input.sex === "female" && ageYears < 52) {
    priorityMicronutrients.push({
      key: "iron",
      reason: "Besoins accrus en fer chez la femme adulte",
      recommendedTarget: 16,
    });
    customNutrientTargets.iron = 16;
  }

  if (
    input.dietaryPreferences.includes("vegan") ||
    input.dietaryPreferences.includes("vegetarian")
  ) {
    priorityMicronutrients.push({
      key: "vitaminB12",
      reason: "Indispensable en alimentation végétarienne / végane",
      recommendedTarget: 4,
    });
    priorityMicronutrients.push({
      key: "omega3",
      reason: "À surveiller sans poisson (graines de chia, lin, noix)",
      recommendedTarget: 2.2,
    });
    customNutrientTargets.omega3 = 2.2;
  }

  if (input.stressLevel === "high" || input.sleepQuality === "poor") {
    const magTarget = input.sex === "male" ? 420 : 360;
    priorityMicronutrients.push({
      key: "magnesium",
      reason: "Aide à la récupération nerveuse, au sommeil et anti-stress",
      recommendedTarget: magTarget,
    });
    customNutrientTargets.magnesium = magTarget;
  }

  if (input.trainingFrequency >= 4) {
    priorityMicronutrients.push({
      key: "potassium",
      reason: "Électrolyte clé pour la récupération musculaire",
      recommendedTarget: 3800,
    });
    customNutrientTargets.potassium = 3800;
  }

  priorityMicronutrients.push({
    key: "vitaminD",
    reason: "Immunité, santé osseuse et performance (souvent déficitaire)",
    recommendedTarget: 15,
  });

  // 8. Insights personnalisés
  const coachInsights: string[] = [
    `Formule utilisée : ${formulaUsed} — métabolisme de base estimé à ${bmr} kcal/j et dépense totale à ${tdee} kcal/j.`,
    `Protéines calibrées à ${targetProteinG} g/j (${proteinPerKg} g/kg) pour préserver/développer ta masse musculaire.`,
  ];

  if (input.somatotype === "endomorph") {
    coachInsights.push(
      "Morphologie endomorphe : glucides modérés et priorité aux protéines + fibres pour la satiété.",
    );
  } else if (input.somatotype === "ectomorph") {
    coachInsights.push(
      "Morphologie ectomorphe : part de glucides plus généreuse pour soutenir ton énergie et ta récupération.",
    );
  }

  if (input.mealsPerDay === 2) {
    coachInsights.push(
      "Rythme 2 repas/jour : vise au moins 40–50g de protéines par repas pour atteindre ton quota facilement.",
    );
  }

  const mode =
    actualDelta <= -100
      ? "deficit"
      : actualDelta >= 100
        ? "surplus"
        : "maintenance";

  return {
    bmi,
    bmiCategory: getBmiCategory(bmi),
    formulaUsed,
    bmr,
    tdee,
    dailyCalorieDelta: actualDelta,
    goals: {
      mode,
      targetCalories,
      targetProteinG,
      targetCarbsG,
      targetFatG,
      targetFiberG,
      targetWaterMl,
    },
    proteinPerKg,
    estimatedWeeksToGoal,
    weeklyWeightChangeKg,
    priorityMicronutrients: priorityMicronutrients.slice(0, 4),
    customNutrientTargets,
    coachInsights,
  };
}
