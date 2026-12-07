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
}

export interface NotificationSettings {
  waterEnabled: boolean;
  mealsEnabled: boolean;
  planEnabled: boolean;
  browserPushEnabled: boolean;
}

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  waterEnabled: true,
  mealsEnabled: true,
  planEnabled: true,
  browserPushEnabled: false,
};
