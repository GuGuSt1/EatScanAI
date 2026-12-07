import type { MealType } from "@/modules/diary";
import type { PlannedItem } from "@/modules/planner";
import type { AppReminder, NotificationSettings } from "./types";

export interface ReminderEvaluationInput {
  nowHour: number;
  todayIso: string;
  waterMl: number;
  targetWaterMl: number;
  todayMealTypesFilled: MealType[];
  todayPlannedItems: PlannedItem[];
  settings: NotificationSettings;
}

function getExpectedWaterRatio(hour: number): { slot: string; ratio: number } | null {
  if (hour >= 20) return { slot: "evening", ratio: 0.9 };
  if (hour >= 17) return { slot: "late-afternoon", ratio: 0.72 };
  if (hour >= 14) return { slot: "afternoon", ratio: 0.55 };
  if (hour >= 11) return { slot: "midday", ratio: 0.3 };
  return null;
}

function isMealOverdue(mealType: MealType, nowHour: number): boolean {
  if (mealType === "breakfast") return nowHour >= 10;
  if (mealType === "lunch") return nowHour >= 14;
  if (mealType === "snack") return nowHour >= 18;
  return nowHour >= 21;
}

/**
 * Calcule la liste des rappels actifs (hydratation, repas manquants, planification)
 * en fonction de l'heure courante et de l'état réel de la journée.
 */
export function evaluateDailyReminders(
  input: ReminderEvaluationInput,
): AppReminder[] {
  const {
    nowHour,
    todayIso,
    waterMl,
    targetWaterMl,
    todayMealTypesFilled,
    todayPlannedItems,
    settings,
  } = input;

  if (!todayIso) return [];

  const reminders: AppReminder[] = [];
  const filledSet = new Set(todayMealTypesFilled);

  // 1. Hydratation
  if (settings.waterEnabled && targetWaterMl > 0) {
    const checkpoint = getExpectedWaterRatio(nowHour);
    if (checkpoint) {
      const expectedMl = Math.round(targetWaterMl * checkpoint.ratio);
      if (waterMl < expectedMl) {
        const deficitMl = Math.max(
          100,
          Math.round((expectedMl - waterMl) / 50) * 50,
        );
        reminders.push({
          id: `water:${todayIso}:${checkpoint.slot}`,
          category: "water",
          severity: waterMl < expectedMl * 0.6 ? "warning" : "info",
          title: "Hydratation en retard",
          message: `Tu es à ${(waterMl / 1000).toFixed(2)} L / ${(targetWaterMl / 1000).toFixed(1)} L. Bois encore ~${deficitMl} ml pour rester dans le rythme.`,
          href: "/",
          actionLabel: "+250 ml",
          quickWaterMl: 250,
        });
      }
    }
  }

  // 2. Repas du Journal non remplis
  if (settings.mealsEnabled) {
    if (nowHour >= 10 && nowHour < 13 && !filledSet.has("breakfast")) {
      reminders.push({
        id: `meal:${todayIso}:breakfast`,
        category: "meal",
        severity: "info",
        title: "Petit-déjeuner non rempli",
        message:
          "Tu n'as pas encore enregistré ton petit-déjeuner dans ton Journal aujourd'hui.",
        href: "/",
        actionLabel: "Remplir",
      });
    } else if (nowHour >= 14 && nowHour < 18 && !filledSet.has("lunch")) {
      reminders.push({
        id: `meal:${todayIso}:lunch`,
        category: "meal",
        severity: "warning",
        title: "Déjeuner non rempli",
        message:
          "Pense à ajouter ton déjeuner dans le Journal pour garder un bilan calorique exact.",
        href: "/",
        actionLabel: "Remplir",
      });
    } else if (nowHour >= 20 && !filledSet.has("dinner")) {
      reminders.push({
        id: `meal:${todayIso}:dinner`,
        category: "meal",
        severity: "warning",
        title: "Dîner non rempli",
        message:
          "Tu n'as pas encore renseigné ton dîner du jour dans le Journal.",
        href: "/",
        actionLabel: "Remplir",
      });
    }
  }

  // 3. Planification (/plan)
  if (settings.planEnabled) {
    if (todayPlannedItems.length === 0 && nowHour >= 9) {
      reminders.push({
        id: `plan:${todayIso}:empty`,
        category: "plan",
        severity: "info",
        title: "Journée non planifiée",
        message:
          "Aucun repas n'est prévu pour aujourd'hui dans ta planification. Génère ta semaine avec l'IA !",
        href: "/plan",
        actionLabel: "Planifier",
      });
    } else {
      const overdueUnchecked = todayPlannedItems.filter(
        (item) => !item.checked && isMealOverdue(item.mealType, nowHour),
      );
      if (overdueUnchecked.length > 0) {
        reminders.push({
          id: `plan:${todayIso}:unchecked:${overdueUnchecked.length}`,
          category: "plan",
          severity: "warning",
          title: `${overdueUnchecked.length} élément(s) planifié(s) non coché(s)`,
          message:
            "Pense à cocher les repas prévus que tu as mangés pour synchroniser ton Journal.",
          href: "/plan",
          actionLabel: "Voir le plan",
        });
      }
    }
  }

  return reminders;
}
