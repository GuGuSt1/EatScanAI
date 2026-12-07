"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { readAccountJson, writeAccountJson } from "@/lib/account-storage";
import { useDiary } from "@/modules/diary";
import { useWeeklyPlan } from "@/modules/planner";
import { evaluateDailyReminders } from "./engine";
import {
  DEFAULT_NOTIFICATION_SETTINGS,
  type AppReminder,
  type NotificationSettings,
} from "./types";

const SETTINGS_KEY = "eatscanai.notifications.settings.v1";
const DISMISSED_KEY = "eatscanai.notifications.dismissed.v1";
const SENT_PUSH_KEY = "eatscanai.notifications.sent_push.v1";

function readJson<T>(key: string, fallback: T): T {
  return readAccountJson<T>(key, fallback);
}

function writeJson(key: string, value: unknown) {
  writeAccountJson(key, value);
}

async function dispatchBrowserNotification(reminder: AppReminder) {
  if (typeof window === "undefined" || !("Notification" in window)) return;
  if (Notification.permission !== "granted") return;

  try {
    if ("serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && "showNotification" in reg) {
        await reg.showNotification(`EatScanAI — ${reminder.title}`, {
          body: reminder.message,
          icon: "/icons/icon-192.png",
          badge: "/icons/icon-192.png",
          tag: reminder.id,
        });
        return;
      }
    }
    new Notification(`EatScanAI — ${reminder.title}`, {
      body: reminder.message,
      icon: "/icons/icon-192.png",
      tag: reminder.id,
    });
  } catch {
    // Ignoré si bloqué par le navigateur
  }
}

export function useNotifications() {
  const { todayIso, goals, getDayEntries, getDayWater, addWater } = useDiary();
  const { items: plannedItems } = useWeeklyPlan();

  const [settings, setSettings] = useState<NotificationSettings>(
    DEFAULT_NOTIFICATION_SETTINGS,
  );
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);
  const [nowHour, setNowHour] = useState<number | null>(null);
  const [permission, setPermission] = useState<
    NotificationPermission | "unsupported"
  >("default");

  useEffect(() => {
    const init = () => {
      setSettings(
        readJson<NotificationSettings>(
          SETTINGS_KEY,
          DEFAULT_NOTIFICATION_SETTINGS,
        ),
      );
      setDismissedIds(readJson<string[]>(DISMISSED_KEY, []));
      setNowHour(new Date().getHours());
      if (typeof window !== "undefined" && "Notification" in window) {
        setPermission(Notification.permission);
      } else {
        setPermission("unsupported");
      }
    };
    init();

    window.addEventListener("eatscanai-notifications-updated", init);
    const interval = window.setInterval(() => {
      setNowHour(new Date().getHours());
    }, 5 * 60 * 1000);

    return () => {
      window.removeEventListener("eatscanai-notifications-updated", init);
      window.clearInterval(interval);
    };
  }, []);

  const todayEntries = useMemo(
    () => (todayIso ? getDayEntries(todayIso) : []),
    [getDayEntries, todayIso],
  );
  const todayWaterMl = todayIso ? getDayWater(todayIso) : 0;
  const todayPlannedItems = useMemo(
    () => (todayIso ? plannedItems.filter((i) => i.date === todayIso) : []),
    [plannedItems, todayIso],
  );

  const allReminders = useMemo(() => {
    if (nowHour === null || !todayIso) return [];
    return evaluateDailyReminders({
      nowHour,
      todayIso,
      waterMl: todayWaterMl,
      targetWaterMl: goals.targetWaterMl,
      todayMealTypesFilled: todayEntries.map((e) => e.mealType),
      todayPlannedItems,
      settings,
    });
  }, [
    nowHour,
    todayIso,
    todayWaterMl,
    goals.targetWaterMl,
    todayEntries,
    todayPlannedItems,
    settings,
  ]);

  const activeReminders = useMemo(
    () => allReminders.filter((r) => !dismissedIds.includes(r.id)),
    [allReminders, dismissedIds],
  );

  // Envoie une notification système (navigateur / PWA iPhone) une seule fois par rappel
  useEffect(() => {
    if (!settings.browserPushEnabled || permission !== "granted") return;
    if (activeReminders.length === 0) return;

    const sent = new Set(readJson<string[]>(SENT_PUSH_KEY, []));
    let updated = false;

    for (const reminder of activeReminders) {
      if (!sent.has(reminder.id)) {
        sent.add(reminder.id);
        updated = true;
        void dispatchBrowserNotification(reminder);
      }
    }

    if (updated) {
      // Garde seulement les 50 derniers IDs envoyés
      writeJson(SENT_PUSH_KEY, Array.from(sent).slice(-50));
    }
  }, [activeReminders, settings.browserPushEnabled, permission]);

  const updateSettings = useCallback(
    (patch: Partial<NotificationSettings>) => {
      setSettings((prev) => {
        const next = { ...prev, ...patch };
        writeJson(SETTINGS_KEY, next);
        if (typeof window !== "undefined") {
          window.dispatchEvent(new Event("eatscanai-notifications-updated"));
        }
        return next;
      });
    },
    [],
  );

  const requestBrowserPermission = useCallback(async () => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      setPermission("unsupported");
      return false;
    }
    const result = await Notification.requestPermission();
    setPermission(result);
    if (result === "granted") {
      updateSettings({ browserPushEnabled: true });
      return true;
    }
    updateSettings({ browserPushEnabled: false });
    return false;
  }, [updateSettings]);

  const dismissReminder = useCallback((id: string) => {
    setDismissedIds((prev) => {
      if (prev.includes(id)) return prev;
      const next = [...prev, id].slice(-60);
      writeJson(DISMISSED_KEY, next);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("eatscanai-notifications-updated"));
      }
      return next;
    });
  }, []);

  const dismissAllReminders = useCallback(() => {
    const idsToDismiss = activeReminders.map((r) => r.id);
    if (idsToDismiss.length === 0) return;
    setDismissedIds((prev) => {
      const merged = Array.from(new Set([...prev, ...idsToDismiss])).slice(-60);
      writeJson(DISMISSED_KEY, merged);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("eatscanai-notifications-updated"));
      }
      return merged;
    });
  }, [activeReminders]);

  const quickAddWater = useCallback(
    (ml: number) => {
      if (!todayIso) return;
      addWater(todayIso, ml);
    },
    [addWater, todayIso],
  );

  return {
    reminders: activeReminders,
    settings,
    permission,
    updateSettings,
    requestBrowserPermission,
    dismissReminder,
    dismissAllReminders,
    quickAddWater,
  };
}
