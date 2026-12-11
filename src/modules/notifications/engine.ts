import type { MealType } from "@/modules/diary";
import type { PlannedItem } from "@/modules/planner";
import {
  DEFAULT_MEAL_TIMES,
  normalizeNotificationSettings,
  type AppReminder,
  type LiveActivityState,
  type NotificationSettings,
} from "./types";

export interface ReminderEvaluationInput {
  nowHour: number;
  nowMinute?: number;
  todayIso: string;
  waterMl: number;
  targetWaterMl: number;
  todayMealTypesFilled: MealType[];
  todayPlannedItems: PlannedItem[];
  settings: NotificationSettings;
}

const MEAL_LABELS: Record<MealType, string> = {
  breakfast: "Petit-déjeuner",
  lunch: "Déjeuner",
  snack: "Collation",
  dinner: "Dîner",
};

function parseTimeToMinutes(timeStr: string, fallbackMinutes: number): number {
  const parts = timeStr.split(":");
  if (parts.length !== 2) return fallbackMinutes;
  const h = Number.parseInt(parts[0], 10);
  const m = Number.parseInt(parts[1], 10);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return fallbackMinutes;
  return Math.max(0, Math.min(23 * 60 + 59, h * 60 + m));
}

function getMealReminderMinutes(settings: NotificationSettings): Record<MealType, number> {
  return {
    breakfast: parseTimeToMinutes(
      settings.mealTimes.breakfast,
      parseTimeToMinutes(DEFAULT_MEAL_TIMES.breakfast, 8 * 60 + 30),
    ),
    lunch: parseTimeToMinutes(
      settings.mealTimes.lunch,
      parseTimeToMinutes(DEFAULT_MEAL_TIMES.lunch, 12 * 60 + 45),
    ),
    snack: parseTimeToMinutes(
      settings.mealTimes.snack,
      parseTimeToMinutes(DEFAULT_MEAL_TIMES.snack, 16 * 60 + 30),
    ),
    dinner: parseTimeToMinutes(
      settings.mealTimes.dinner,
      parseTimeToMinutes(DEFAULT_MEAL_TIMES.dinner, 20 * 60),
    ),
  };
}

function isMealOverdue(
  mealType: MealType,
  nowTotalMinutes: number,
  mealMinutes: Record<MealType, number>,
): boolean {
  return nowTotalMinutes >= mealMinutes[mealType] + 60;
}

function formatCountdown(diffMinutes: number): string {
  const safe = Math.max(1, Math.round(diffMinutes));
  if (safe < 60) return `dans ${safe} min`;
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return m === 0 ? `dans ${h}h` : `dans ${h}h ${m.toString().padStart(2, "0")}`;
}

/**
 * Calcule la liste des rappels actifs (hydratation, repas manquants, planification)
 * en fonction de l'heure courante, des horaires configurés et de l'état de la journée.
 */
export function evaluateDailyReminders(
  input: ReminderEvaluationInput,
): AppReminder[] {
  const {
    nowHour,
    nowMinute = 0,
    todayIso,
    waterMl,
    targetWaterMl,
    todayMealTypesFilled,
    todayPlannedItems,
  } = input;

  if (!todayIso) return [];

  const settings = normalizeNotificationSettings(input.settings);
  const nowTotalMinutes = Math.max(
    0,
    Math.min(23 * 60 + 59, nowHour * 60 + nowMinute),
  );
  const reminders: AppReminder[] = [];
  const filledSet = new Set(todayMealTypesFilled);
  const mealMinutes = getMealReminderMinutes(settings);

  // 1. Hydratation selon les créneaux personnalisés
  if (
    settings.waterEnabled &&
    targetWaterMl > 0 &&
    settings.waterTimes.length > 0
  ) {
    const sortedSlots = [...settings.waterTimes].sort();
    const passedSlots = sortedSlots.filter(
      (slot) => parseTimeToMinutes(slot, 0) <= nowTotalMinutes,
    );

    if (passedSlots.length > 0) {
      const ratio =
        passedSlots.length === sortedSlots.length
          ? 0.9
          : Math.min(0.9, passedSlots.length / sortedSlots.length);
      const expectedMl = Math.round(targetWaterMl * ratio);

      if (waterMl < expectedMl) {
        const lastSlot = passedSlots[passedSlots.length - 1]!;
        const deficitMl = Math.max(
          100,
          Math.round((expectedMl - waterMl) / 50) * 50,
        );
        reminders.push({
          id: `water:${todayIso}:${lastSlot}`,
          category: "water",
          severity: waterMl < expectedMl * 0.6 ? "warning" : "info",
          title: `Pause eau (${lastSlot})`,
          message: `Tu es à ${(waterMl / 1000).toFixed(2)} L / ${(targetWaterMl / 1000).toFixed(1)} L. Bois encore ~${deficitMl} ml pour rester dans ton rythme.`,
          href: "/",
          actionLabel: "+250 ml",
          quickWaterMl: 250,
        });
      }
    }
  }

  // 2. Repas du Journal non remplis selon les horaires choisis
  if (settings.mealsEnabled) {
    const breakfastEnd = Math.max(
      mealMinutes.breakfast + 240,
      mealMinutes.lunch,
    );
    const lunchEnd = Math.max(mealMinutes.lunch + 240, mealMinutes.dinner);
    const snackEnd = Math.max(mealMinutes.snack + 180, mealMinutes.dinner);

    if (
      nowTotalMinutes >= mealMinutes.breakfast &&
      nowTotalMinutes < breakfastEnd &&
      !filledSet.has("breakfast")
    ) {
      reminders.push({
        id: `meal:${todayIso}:breakfast`,
        category: "meal",
        severity: "info",
        title: `Petit-déjeuner (${settings.mealTimes.breakfast})`,
        message:
          "Tu n'as pas encore enregistré ton petit-déjeuner dans ton Journal aujourd'hui.",
        href: "/",
        actionLabel: "Remplir",
        mealTypeToLog: "breakfast",
      });
    } else if (
      nowTotalMinutes >= mealMinutes.lunch &&
      nowTotalMinutes < lunchEnd &&
      !filledSet.has("lunch")
    ) {
      reminders.push({
        id: `meal:${todayIso}:lunch`,
        category: "meal",
        severity: "warning",
        title: `Déjeuner (${settings.mealTimes.lunch})`,
        message:
          "Pense à ajouter ton déjeuner dans le Journal pour garder un bilan calorique exact.",
        href: "/",
        actionLabel: "Remplir",
        mealTypeToLog: "lunch",
      });
    } else if (
      settings.snackEnabled &&
      nowTotalMinutes >= mealMinutes.snack &&
      nowTotalMinutes < snackEnd &&
      !filledSet.has("snack")
    ) {
      reminders.push({
        id: `meal:${todayIso}:snack`,
        category: "meal",
        severity: "info",
        title: `Collation (${settings.mealTimes.snack})`,
        message:
          "C'est l'heure prévue pour ta collation — ajoute-la en un clic au Journal.",
        href: "/",
        actionLabel: "Remplir",
        mealTypeToLog: "snack",
      });
    } else if (
      nowTotalMinutes >= mealMinutes.dinner &&
      !filledSet.has("dinner")
    ) {
      reminders.push({
        id: `meal:${todayIso}:dinner`,
        category: "meal",
        severity: "warning",
        title: `Dîner (${settings.mealTimes.dinner})`,
        message:
          "Tu n'as pas encore renseigné ton dîner du jour dans le Journal.",
        href: "/",
        actionLabel: "Remplir",
        mealTypeToLog: "dinner",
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
        (item) =>
          !item.checked &&
          isMealOverdue(item.mealType, nowTotalMinutes, mealMinutes),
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

export const buildSmartReminders = evaluateDailyReminders;

/**
 * Calcule l'état temps réel de la carte « Live Activity » affichée sur l'accueil
 * (rappel urgent immédiat, prochain compte à rebours ou journée complétée).
 */
export function computeNextLiveActivity(
  input: ReminderEvaluationInput,
): LiveActivityState {
  const settings = normalizeNotificationSettings(input.settings);
  const nowMinute = input.nowMinute ?? 0;
  const nowTotalMinutes = Math.max(
    0,
    Math.min(23 * 60 + 59, input.nowHour * 60 + nowMinute),
  );
  const activeReminders = evaluateDailyReminders(input);

  const waterPct =
    input.targetWaterMl > 0
      ? Math.min(100, Math.round((input.waterMl / input.targetWaterMl) * 100))
      : 100;
  const trackedMeals: MealType[] = settings.snackEnabled
    ? ["breakfast", "lunch", "snack", "dinner"]
    : ["breakfast", "lunch", "dinner"];
  const filledSet = new Set(input.todayMealTypesFilled);
  const mealsFilledCount = trackedMeals.filter((m) => filledSet.has(m)).length;
  const mealsPct = Math.round((mealsFilledCount / trackedMeals.length) * 100);

  if (activeReminders.length > 0) {
    const primary = activeReminders[0]!;
    if (primary.category === "water") {
      return {
        mode: "urgent",
        category: "water",
        badgeLabel: "RAPPEL EAU",
        title: primary.title,
        subtitle: primary.message,
        countdownLabel: "Maintenant",
        progressPct: waterPct,
        progressCaption: `${(input.waterMl / 1000).toFixed(2)} / ${(input.targetWaterMl / 1000).toFixed(1)} L`,
        actionLabel: primary.actionLabel,
        actionHref: primary.href,
        quickWaterMl: primary.quickWaterMl ?? 250,
      };
    }

    if (primary.category === "meal") {
      return {
        mode: "urgent",
        category: "meal",
        badgeLabel: "REPAS EN ATTENTE",
        title: primary.title,
        subtitle: primary.message,
        countdownLabel: "Maintenant",
        progressPct: mealsPct,
        progressCaption: `${mealsFilledCount} / ${trackedMeals.length} repas notés`,
        actionLabel: "Noter",
        actionHref: primary.href,
        mealTypeToLog: primary.mealTypeToLog,
      };
    }

    const totalPlan = input.todayPlannedItems.length;
    const checkedPlan = input.todayPlannedItems.filter((i) => i.checked).length;
    const planPct =
      totalPlan > 0 ? Math.round((checkedPlan / totalPlan) * 100) : 0;

    return {
      mode: "urgent",
      category: "plan",
      badgeLabel: "PLANNING",
      title: primary.title,
      subtitle: primary.message,
      countdownLabel: "À jour",
      progressPct: planPct,
      progressCaption:
        totalPlan > 0
          ? `${checkedPlan} / ${totalPlan} cochés`
          : "Aucun repas planifié",
      actionLabel: primary.actionLabel,
      actionHref: primary.href,
    };
  }

  // Sinon, chercher le prochain créneau eau ou repas à venir aujourd'hui
  type Candidate = {
    minutes: number;
    timeLabel: string;
    category: "water" | "meal";
    mealType?: MealType;
  };
  const upcoming: Candidate[] = [];

  if (settings.waterEnabled && input.waterMl < input.targetWaterMl) {
    for (const slot of settings.waterTimes) {
      const m = parseTimeToMinutes(slot, -1);
      if (m > nowTotalMinutes) {
        upcoming.push({ minutes: m, timeLabel: slot, category: "water" });
      }
    }
  }

  if (settings.mealsEnabled) {
    const mealMinutes = getMealReminderMinutes(settings);
    for (const mealType of trackedMeals) {
      if (filledSet.has(mealType)) continue;
      const m = mealMinutes[mealType];
      if (m > nowTotalMinutes) {
        upcoming.push({
          minutes: m,
          timeLabel: settings.mealTimes[mealType],
          category: "meal",
          mealType,
        });
      }
    }
  }

  upcoming.sort((a, b) => a.minutes - b.minutes);
  const next = upcoming[0];

  if (next) {
    const countdownLabel = formatCountdown(next.minutes - nowTotalMinutes);
    if (next.category === "water") {
      return {
        mode: "upcoming",
        category: "water",
        badgeLabel: "PROCHAIN VERRE",
        title: `Hydratation à ${next.timeLabel}`,
        subtitle: `Objectif : ${(input.targetWaterMl / 1000).toFixed(1)} L sur la journée`,
        countdownLabel,
        targetTimeLabel: next.timeLabel,
        progressPct: waterPct,
        progressCaption: `${(input.waterMl / 1000).toFixed(2)} / ${(input.targetWaterMl / 1000).toFixed(1)} L`,
        actionLabel: "+250 ml",
        actionHref: "/",
        quickWaterMl: 250,
      };
    }

    const mealLabel = next.mealType ? MEAL_LABELS[next.mealType] : "Repas";
    return {
      mode: "upcoming",
      category: "meal",
      badgeLabel: "PROCHAIN REPAS",
      title: `${mealLabel} à ${next.timeLabel}`,
      subtitle: "Prépare ou scanne ton assiette en un clic dès que tu passes à table.",
      countdownLabel,
      targetTimeLabel: next.timeLabel,
      progressPct: mealsPct,
      progressCaption: `${mealsFilledCount} / ${trackedMeals.length} repas notés`,
      actionLabel: "Ajouter",
      actionHref: "/",
      mealTypeToLog: next.mealType,
    };
  }

  return {
    mode: "completed",
    category: "all_done",
    badgeLabel: "OBJECTIFS DU JOUR",
    title: "Rappels à jour aujourd'hui",
    subtitle: "Hydratation et repas principaux bien suivis pour aujourd'hui.",
    countdownLabel: "100 %",
    progressPct: Math.min(100, Math.round((waterPct + mealsPct) / 2)),
    progressCaption: `${(input.waterMl / 1000).toFixed(2)} L · ${mealsFilledCount}/${trackedMeals.length} repas`,
    actionLabel: "Scanner",
    actionHref: "/scan",
  };
}
