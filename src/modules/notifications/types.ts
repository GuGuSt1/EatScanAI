import type { MealType } from "@/modules/diary";

export type ReminderCategory = "water" | "meal" | "plan";

export interface AppReminder {
  id: string;
  category: ReminderCategory;
  severity: "info" | "warning";
  title: string;
  message: string;
  href: string;
  actionLabel: string;
  quickWaterMl?: number;
  mealTypeToLog?: MealType;
}

export interface MealReminderTimes {
  breakfast: string;
  lunch: string;
  snack: string;
  dinner: string;
}

export interface NotificationSettings {
  waterEnabled: boolean;
  mealsEnabled: boolean;
  planEnabled: boolean;
  browserPushEnabled: boolean;
  waterTimes: string[];
  mealTimes: MealReminderTimes;
  snackEnabled: boolean;
  liveBannerEnabled: boolean;
  persistentOsNotifications: boolean;
}

export interface LiveActivityState {
  mode: "urgent" | "upcoming" | "completed";
  category: ReminderCategory | "all_done";
  badgeLabel: string;
  title: string;
  subtitle: string;
  countdownLabel: string;
  targetTimeLabel?: string;
  progressPct: number;
  progressCaption: string;
  actionLabel: string;
  actionHref: string;
  quickWaterMl?: number;
  mealTypeToLog?: MealType;
}

export const DEFAULT_WATER_TIMES = ["10:00", "13:30", "16:30", "19:30"];

export const DEFAULT_MEAL_TIMES: MealReminderTimes = {
  breakfast: "08:30",
  lunch: "12:45",
  snack: "16:30",
  dinner: "20:00",
};

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  waterEnabled: true,
  mealsEnabled: true,
  planEnabled: true,
  browserPushEnabled: false,
  waterTimes: DEFAULT_WATER_TIMES,
  mealTimes: DEFAULT_MEAL_TIMES,
  snackEnabled: false,
  liveBannerEnabled: true,
  persistentOsNotifications: true,
};

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isValidTimeString(value: unknown): value is string {
  return typeof value === "string" && TIME_PATTERN.test(value.trim());
}

function sanitizeTime(value: unknown, fallback: string): string {
  return isValidTimeString(value) ? value.trim() : fallback;
}

export function normalizeNotificationSettings(
  raw?: Partial<NotificationSettings> | null,
): NotificationSettings {
  const source: Partial<NotificationSettings> = raw ?? {};
  const rawMealTimes: Partial<MealReminderTimes> = source.mealTimes ?? {};

  const waterTimes = Array.isArray(source.waterTimes)
    ? Array.from(
        new Set(
          source.waterTimes
            .filter((t): t is string => isValidTimeString(t))
            .map((t) => t.trim()),
        ),
      ).sort()
    : [...DEFAULT_WATER_TIMES];

  return {
    waterEnabled:
      typeof source.waterEnabled === "boolean"
        ? source.waterEnabled
        : DEFAULT_NOTIFICATION_SETTINGS.waterEnabled,
    mealsEnabled:
      typeof source.mealsEnabled === "boolean"
        ? source.mealsEnabled
        : DEFAULT_NOTIFICATION_SETTINGS.mealsEnabled,
    planEnabled:
      typeof source.planEnabled === "boolean"
        ? source.planEnabled
        : DEFAULT_NOTIFICATION_SETTINGS.planEnabled,
    browserPushEnabled:
      typeof source.browserPushEnabled === "boolean"
        ? source.browserPushEnabled
        : DEFAULT_NOTIFICATION_SETTINGS.browserPushEnabled,
    waterTimes,
    mealTimes: {
      breakfast: sanitizeTime(
        rawMealTimes.breakfast,
        DEFAULT_MEAL_TIMES.breakfast,
      ),
      lunch: sanitizeTime(rawMealTimes.lunch, DEFAULT_MEAL_TIMES.lunch),
      snack: sanitizeTime(rawMealTimes.snack, DEFAULT_MEAL_TIMES.snack),
      dinner: sanitizeTime(rawMealTimes.dinner, DEFAULT_MEAL_TIMES.dinner),
    },
    snackEnabled:
      typeof source.snackEnabled === "boolean"
        ? source.snackEnabled
        : DEFAULT_NOTIFICATION_SETTINGS.snackEnabled,
    liveBannerEnabled:
      typeof source.liveBannerEnabled === "boolean"
        ? source.liveBannerEnabled
        : DEFAULT_NOTIFICATION_SETTINGS.liveBannerEnabled,
    persistentOsNotifications:
      typeof source.persistentOsNotifications === "boolean"
        ? source.persistentOsNotifications
        : DEFAULT_NOTIFICATION_SETTINGS.persistentOsNotifications,
  };
}
