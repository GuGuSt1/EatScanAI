"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { readAccountJson, writeAccountJson } from "@/lib/account-storage";
import { useDiary } from "@/modules/diary";
import { useWeeklyPlan } from "@/modules/planner";
import { computeNextLiveActivity, evaluateDailyReminders } from "./engine";
import {
  DEFAULT_NOTIFICATION_SETTINGS,
  normalizeNotificationSettings,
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

async function dispatchBrowserNotification(
  reminder: AppReminder,
  persistent: boolean,
) {
  if (typeof window === "undefined" || !("Notification" in window)) return;
  if (Notification.permission !== "granted") return;

  const title = `EatScanAI — ${reminder.title}`;
  const tag = persistent ? "eatscanai-live-reminder" : reminder.id;

  try {
    if ("serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && "showNotification" in reg) {
        const baseOptions = {
          body: reminder.message,
          icon: "/icons/icon-192.png",
          badge: "/icons/icon-192.png",
          tag,
          requireInteraction: persistent,
          renotify: persistent,
          data: {
            url: reminder.href,
            quickWaterMl: reminder.quickWaterMl,
          },
        };
        const actions = reminder.quickWaterMl
          ? [
              { action: "add-water", title: "+250 ml d'eau" },
              { action: "open", title: "Ouvrir" },
            ]
          : [{ action: "open", title: reminder.actionLabel || "Ouvrir" }];

        try {
          await reg.showNotification(title, {
            ...baseOptions,
            actions,
          } as NotificationOptions);
          return;
        } catch {
          // Certains navigateurs (ex. Safari iOS) rejettent `actions` sur showNotification
          await reg.showNotification(title, baseOptions as NotificationOptions);
          return;
        }
      }
    }

    new Notification(title, {
      body: reminder.message,
      icon: "/icons/icon-192.png",
      tag,
      requireInteraction: persistent,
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
  const [nowClock, setNowClock] = useState<{
    hour: number;
    minute: number;
  } | null>(null);
  const [permission, setPermission] = useState<
    NotificationPermission | "unsupported"
  >("default");

  useEffect(() => {
    const readCurrentClock = () => {
      const now = new Date();
      return { hour: now.getHours(), minute: now.getMinutes() };
    };

    const init = () => {
      setSettings(
        normalizeNotificationSettings(
          readJson<Partial<NotificationSettings>>(
            SETTINGS_KEY,
            DEFAULT_NOTIFICATION_SETTINGS,
          ),
        ),
      );
      setDismissedIds(readJson<string[]>(DISMISSED_KEY, []));
      setNowClock(readCurrentClock());
      if (typeof window !== "undefined" && "Notification" in window) {
        setPermission(Notification.permission);
      } else {
        setPermission("unsupported");
      }
    };
    init();

    window.addEventListener("eatscanai-notifications-updated", init);
    const interval = window.setInterval(() => {
      setNowClock(readCurrentClock());
    }, 60 * 1000);

    return () => {
      window.removeEventListener("eatscanai-notifications-updated", init);
      window.clearInterval(interval);
    };
  }, []);

  // Écoute les clics sur l'action "+250 ml" des notifications Service Worker et ?quickWater=
  useEffect(() => {
    if (!todayIso || typeof window === "undefined") return;

    const params = new URLSearchParams(window.location.search);
    const rawMl = params.get("quickWater");
    if (rawMl) {
      const parsedMl = Number.parseInt(rawMl, 10);
      if (Number.isFinite(parsedMl) && parsedMl > 0) {
        addWater(todayIso, parsedMl);
      }
      params.delete("quickWater");
      const nextSearch = params.toString();
      const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ""}${window.location.hash}`;
      window.history.replaceState({}, "", nextUrl);
    }

    if (!("serviceWorker" in navigator)) return;
    const handleSwMessage = (event: MessageEvent) => {
      if (event.data?.type === "EATSCAN_QUICK_WATER") {
        const ml = Number(event.data?.ml) || 250;
        addWater(todayIso, ml);
      }
    };

    navigator.serviceWorker.addEventListener("message", handleSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener("message", handleSwMessage);
    };
  }, [addWater, todayIso]);

  const todayEntries = useMemo(
    () => (todayIso ? getDayEntries(todayIso) : []),
    [getDayEntries, todayIso],
  );
  const todayWaterMl = todayIso ? getDayWater(todayIso) : 0;
  const todayPlannedItems = useMemo(
    () => (todayIso ? plannedItems.filter((i) => i.date === todayIso) : []),
    [plannedItems, todayIso],
  );
  const todayMealTypesFilled = useMemo(
    () => todayEntries.map((e) => e.mealType),
    [todayEntries],
  );

  const allReminders = useMemo(() => {
    if (!nowClock || !todayIso) return [];
    return evaluateDailyReminders({
      nowHour: nowClock.hour,
      nowMinute: nowClock.minute,
      todayIso,
      waterMl: todayWaterMl,
      targetWaterMl: goals.targetWaterMl,
      todayMealTypesFilled,
      todayPlannedItems,
      settings,
    });
  }, [
    nowClock,
    todayIso,
    todayWaterMl,
    goals.targetWaterMl,
    todayMealTypesFilled,
    todayPlannedItems,
    settings,
  ]);

  const activeReminders = useMemo(
    () => allReminders.filter((r) => !dismissedIds.includes(r.id)),
    [allReminders, dismissedIds],
  );

  const liveActivity = useMemo(() => {
    if (!nowClock || !todayIso) return null;
    return computeNextLiveActivity({
      nowHour: nowClock.hour,
      nowMinute: nowClock.minute,
      todayIso,
      waterMl: todayWaterMl,
      targetWaterMl: goals.targetWaterMl,
      todayMealTypesFilled,
      todayPlannedItems,
      settings,
    });
  }, [
    nowClock,
    todayIso,
    todayWaterMl,
    goals.targetWaterMl,
    todayMealTypesFilled,
    todayPlannedItems,
    settings,
  ]);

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
        void dispatchBrowserNotification(
          reminder,
          settings.persistentOsNotifications,
        );
      }
    }

    if (updated) {
      // Garde seulement les 50 derniers IDs envoyés
      writeJson(SENT_PUSH_KEY, Array.from(sent).slice(-50));
    }
  }, [
    activeReminders,
    settings.browserPushEnabled,
    settings.persistentOsNotifications,
    permission,
  ]);

  const updateSettings = useCallback(
    (patch: Partial<NotificationSettings>) => {
      setSettings((prev) => {
        const next = normalizeNotificationSettings({ ...prev, ...patch });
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

  const sendTestNotification = useCallback(async (): Promise<{
    ok: boolean;
    message: string;
  }> => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      return {
        ok: false,
        message:
          "Les notifications système ne sont pas supportées ici (sur iPhone, ajoute d'abord EatScanAI à l'écran d'accueil).",
      };
    }

    let currentPermission = Notification.permission;
    if (currentPermission !== "granted") {
      const granted = await requestBrowserPermission();
      currentPermission = granted ? "granted" : Notification.permission;
    }

    if (currentPermission !== "granted") {
      return {
        ok: false,
        message:
          "Autorisation refusée ou bloquée dans les réglages du navigateur.",
      };
    }

    const sampleReminder: AppReminder = {
      id: `test:${Date.now()}`,
      category: "water",
      severity: "info",
      title: "Rappel actif EatScanAI",
      message:
        "Tes rappels d'eau et de repas sont bien configurés et prêts à rester épinglés.",
      href: "/",
      actionLabel: "+250 ml",
      quickWaterMl: 250,
    };

    await dispatchBrowserNotification(
      sampleReminder,
      settings.persistentOsNotifications,
    );

    return {
      ok: true,
      message: "Notification de test envoyée !",
    };
  }, [requestBrowserPermission, settings.persistentOsNotifications]);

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
    liveActivity,
    settings,
    permission,
    updateSettings,
    requestBrowserPermission,
    sendTestNotification,
    dismissReminder,
    dismissAllReminders,
    quickAddWater,
  };
}
