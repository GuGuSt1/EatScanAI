"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  Bell,
  BellRing,
  CalendarCheck2,
  CheckCircle2,
  Droplets,
  Trash2,
  Utensils,
  X,
} from "lucide-react";
import {
  useNotifications,
  type AppReminder,
} from "@/modules/notifications";
import { cn } from "@/lib/utils";

function CategoryIcon({ category }: { category: AppReminder["category"] }) {
  if (category === "water") {
    return <Droplets className="h-4 w-4 shrink-0 text-cyan-500" />;
  }
  if (category === "meal") {
    return <Utensils className="h-4 w-4 shrink-0 text-amber-500" />;
  }
  return <CalendarCheck2 className="h-4 w-4 shrink-0 text-primary" />;
}

export function NotificationCenter() {
  const [open, setOpen] = useState(false);
  const {
    reminders,
    settings,
    permission,
    updateSettings,
    requestBrowserPermission,
    dismissReminder,
    dismissAllReminders,
    quickAddWater,
  } = useNotifications();

  const count = reminders.length;

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  async function handleToggleBrowserPush() {
    if (settings.browserPushEnabled) {
      updateSettings({ browserPushEnabled: false });
      return;
    }
    await requestBrowserPermission();
  }

  const modal =
    open && typeof document !== "undefined"
      ? createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
            onClick={() => setOpen(false)}
          >
            <div
              className="max-h-[88vh] w-full max-w-md overflow-y-auto rounded-2xl border border-border bg-card p-5 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mb-4 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <BellRing className="h-5 w-5 text-primary" />
                  <div>
                    <h2 className="text-base font-bold">
                      Rappels &amp; Notifications
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Hydratation, repas du jour et planification
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                  aria-label="Fermer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* Liste des rappels actifs */}
              {reminders.length === 0 ? (
                <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border px-4 py-8 text-center">
                  <CheckCircle2 className="h-7 w-7 text-emerald-500" />
                  <p className="text-sm font-semibold text-foreground">
                    Tout est à jour !
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Ton hydratation, tes repas et ta planification sont dans les
                    clous pour l&apos;instant.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={dismissAllReminders}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                    >
                      <Trash2 className="h-3 w-3" />
                      Tout effacer
                    </button>
                  </div>
                  <ul className="space-y-2.5">
                    {reminders.map((r) => (
                      <li
                        key={r.id}
                        className={cn(
                          "rounded-xl border p-3.5",
                          r.severity === "warning"
                            ? "border-amber-500/30 bg-amber-500/5"
                            : "border-border bg-background",
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2.5">
                            <div className="mt-0.5">
                              <CategoryIcon category={r.category} />
                            </div>
                            <div className="space-y-1">
                              <p className="text-xs font-bold text-foreground">
                                {r.title}
                              </p>
                              <p className="text-xs leading-relaxed text-muted-foreground">
                                {r.message}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => dismissReminder(r.id)}
                            className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                            aria-label="Ignorer ce rappel aujourd'hui"
                            title="Ignorer pour aujourd'hui"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <div className="mt-2.5 flex justify-end gap-2">
                          {r.quickWaterMl ? (
                            <button
                              type="button"
                              onClick={() => quickAddWater(r.quickWaterMl!)}
                              className="inline-flex items-center gap-1 rounded-lg bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-700"
                            >
                              <Droplets className="h-3.5 w-3.5" />
                              {r.actionLabel}
                            </button>
                          ) : (
                            <Link
                              href={r.href}
                              onClick={() => setOpen(false)}
                              className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-90"
                            >
                              {r.actionLabel}
                            </Link>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Préférences de rappels */}
              <div className="mt-5 space-y-2.5 border-t border-border pt-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-foreground">
                    Paramètres des rappels
                  </p>
                  <Link
                    href="/settings#notifications"
                    onClick={() => setOpen(false)}
                    className="text-[11px] font-semibold text-primary hover:underline"
                  >
                    Régler les horaires →
                  </Link>
                </div>

                <label className="flex cursor-pointer items-center justify-between rounded-xl border border-border bg-background px-3 py-2 text-xs">
                  <span className="flex items-center gap-2 font-medium">
                    <Droplets className="h-3.5 w-3.5 text-cyan-500" />
                    Rappel hydratation
                  </span>
                  <input
                    type="checkbox"
                    checked={settings.waterEnabled}
                    onChange={(e) =>
                      updateSettings({ waterEnabled: e.target.checked })
                    }
                    className="h-4 w-4 accent-primary"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between rounded-xl border border-border bg-background px-3 py-2 text-xs">
                  <span className="flex items-center gap-2 font-medium">
                    <Utensils className="h-3.5 w-3.5 text-amber-500" />
                    Rappel repas non rempli
                  </span>
                  <input
                    type="checkbox"
                    checked={settings.mealsEnabled}
                    onChange={(e) =>
                      updateSettings({ mealsEnabled: e.target.checked })
                    }
                    className="h-4 w-4 accent-primary"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between rounded-xl border border-border bg-background px-3 py-2 text-xs">
                  <span className="flex items-center gap-2 font-medium">
                    <CalendarCheck2 className="h-3.5 w-3.5 text-primary" />
                    Rappel planification du jour
                  </span>
                  <input
                    type="checkbox"
                    checked={settings.planEnabled}
                    onChange={(e) =>
                      updateSettings({ planEnabled: e.target.checked })
                    }
                    className="h-4 w-4 accent-primary"
                  />
                </label>

                <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-muted/40 px-3 py-2.5 text-xs">
                  <div>
                    <p className="font-semibold text-foreground">
                      Notifications système (Navigateur / iPhone)
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {permission === "unsupported"
                        ? "Non supporté sur ce navigateur (ajoute l'app à l'écran d'accueil sur iPhone)."
                        : permission === "denied"
                          ? "Bloquées dans les réglages du navigateur."
                          : settings.browserPushEnabled &&
                              permission === "granted"
                            ? "Activées : tu recevras une alerte dès qu'un rappel se déclenche."
                            : "Reçois une notification même en arrière-plan."}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={
                      permission === "unsupported" || permission === "denied"
                    }
                    onClick={() => void handleToggleBrowserPush()}
                    className={cn(
                      "shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-40",
                      settings.browserPushEnabled && permission === "granted"
                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                        : "bg-primary text-primary-foreground hover:opacity-90",
                    )}
                  >
                    {settings.browserPushEnabled && permission === "granted"
                      ? "Actif"
                      : "Activer"}
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-background text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
        aria-label={`Notifications (${count})`}
        title="Rappels hydratation, repas & planification"
      >
        {count > 0 ? (
          <BellRing className="h-4 w-4 text-primary" />
        ) : (
          <Bell className="h-4 w-4" />
        )}
        {count > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white tabular-nums">
            {count}
          </span>
        )}
      </button>

      {modal}
    </>
  );
}
