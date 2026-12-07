import type { DietGoals } from "@/modules/diary";
import type { BiologicalSex, NutrientKey } from "@/modules/nutrition";

export type PrimaryGoal =
  | "fat_loss"
  | "recomp"
  | "maintenance"
  | "lean_bulk"
  | "performance";

export type GoalPace = "gentle" | "balanced" | "ambitious";

export type Somatotype = "ectomorph" | "mesomorph" | "endomorph";

export type BodyFatBracket =
  | "unknown"
  | "very_lean" // ~10% H / ~17% F
  | "lean" // ~15% H / ~22% F
  | "average" // ~21% H / ~28% F
  | "above_avg" // ~28% H / ~35% F
  | "high"; // ~35% H / ~42% F

export type DailyNeatLevel = "desk" | "mixed" | "physical";

export type TrainingFrequency = 0 | 2 | 4 | 6 | 7;

export type TrainingType = "none" | "strength" | "cardio" | "mixed";

export type DietaryPreference =
  | "omnivore"
  | "vegetarian"
  | "vegan"
  | "pescatarian"
  | "halal"
  | "no_pork"
  | "lactose_free"
  | "gluten_free"
  | "low_carb";

export type SleepQuality = "good" | "average" | "poor";
export type StressLevel = "low" | "moderate" | "high";

export interface OnboardingProfileInput {
  firstName: string;
  email?: string;
  primaryGoal: PrimaryGoal;
  pace: GoalPace;
  sex: BiologicalSex;
  ageYears: number;
  heightCm: number;
  weightKg: number;
  targetWeightKg: number;
  somatotype: Somatotype;
  bodyFatBracket: BodyFatBracket;
  neatLevel: DailyNeatLevel;
  trainingFrequency: TrainingFrequency;
  trainingType: TrainingType;
  dietaryPreferences: DietaryPreference[];
  mealsPerDay: 2 | 3 | 4 | 5;
  sleepQuality: SleepQuality;
  stressLevel: StressLevel;
}

export interface PriorityMicronutrient {
  key: NutrientKey;
  reason: string;
  recommendedTarget: number;
}

export interface ComputedNutritionPlan {
  bmi: number;
  bmiCategory: string;
  formulaUsed: "Katch-McArdle (masse maigre)" | "Mifflin-St Jeor";
  bmr: number;
  tdee: number;
  dailyCalorieDelta: number;
  goals: DietGoals;
  proteinPerKg: number;
  estimatedWeeksToGoal: number | null;
  weeklyWeightChangeKg: number;
  priorityMicronutrients: PriorityMicronutrient[];
  customNutrientTargets: Partial<Record<NutrientKey, number>>;
  coachInsights: string[];
}

export interface SavedUserProfile {
  completed: boolean;
  completedAt: string | null;
  input: OnboardingProfileInput;
  plan: ComputedNutritionPlan;
}

export const DEFAULT_ONBOARDING_INPUT: OnboardingProfileInput = {
  firstName: "",
  email: "",
  primaryGoal: "fat_loss",
  pace: "balanced",
  sex: "male",
  ageYears: 27,
  heightCm: 178,
  weightKg: 80,
  targetWeightKg: 73,
  somatotype: "mesomorph",
  bodyFatBracket: "average",
  neatLevel: "desk",
  trainingFrequency: 4,
  trainingType: "strength",
  dietaryPreferences: ["omnivore"],
  mealsPerDay: 3,
  sleepQuality: "average",
  stressLevel: "moderate",
};
