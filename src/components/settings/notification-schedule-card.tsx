"use client";

import { useState } from "react";
import {
  BellRing,
  CalendarCheck2,
  Clock,
  Droplets,
  Info,
  Loader2,
  Pin,
  Plus,
  Send,
  Trash2,
  Utensils,
} from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  DEFAULT_WATER_TIMES,
  isValidTimeString,
  useNotifications,
  type MealReminderTimes,
} from "@/modules/notifications";
import { cn } from "@/lib/utils";

const WATER_PLUS_PRESET = [
  "09:00",
  "11:30",
  "14:00",
  "16:30",
  "19:00",
  "21:00",
];

const MEAL_FIELDS: Array<{
  key: keyof MealReminderTimes;
  label: string;
}> = [
  { key: "breakfast", label: "Petit-déjeuner" },
  { key: "lunch", label: "Déjeuner" },
  { key: "snack", label: "Collation" },
  { key: "dinner", label: "Dîner" },
];

export function NotificationScheduleCard() {
  const { settings, updateSettings, sendTestNotification } =
    useNotifications();

  const [newWaterTime, setNewWaterTime] = useState("15:00");
  const [testing, setTesting] = useState(false);
  const [testFeedback, setTestFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  function handleUpdateWaterSlot(index: number, nextTime: string) {
    if (!isValidTimeString(nextTime)) return;
    const updated = settings.waterTimes.map((t, idx) =>
      idx === index ? nextTime : t,
    );
    updateSettings({ waterTimes: updated });
  }

  function handleRemoveWaterSlot(index: number) {
    updateSettings({
      waterTimes: settings.waterTimes.filter((_, idx) => idx !== index),
    });
  }

  function handleAddWaterSlot() {
    if (!isValidTimeString(newWaterTime)) return;
    updateSettings({
      waterTimes: [...settings.waterTimes, newWaterTime],
    });
  }

  function handleUpdateMealTime(key: keyof MealReminderTimes, nextTime: string) {
    if (!isValidTimeString(nextTime)) return;
    updateSettings({
      mealTimes: {
        ...settings.mealTimes,
        [key]: nextTime,
      },
    });
  }

  async function handleTestNotification() {
    setTesting(true);
    setTestFeedback(null);
    try {
      const result = await sendTestNotification();
      setTestFeedback(result);
    } finally {
      setTesting(false);
    }
  }

  return (
    <Card id="notifications" className="scroll-mt-20">
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <BellRing className="h-4 w-4 text-primary" />
            <CardTitle>Horaires de rappels &amp; Notifications</CardTitle>
          </div>
          <CardDescription>
            Choisis tes heures pour boire de l&apos;eau, enregistrer tes repas
            et garde la carte Live Activity épinglée sur l&apos;accueil.
          </CardDescription>
        </div>

        <button
          type="button"
          disabled={testing}
          onClick={() => void handleTestNotification()}
          className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground shadow-xs hover:opacity-90 disabled:opacity-50"
        >
          {testing ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Send className="h-3.5 w-3.5" />
          )}
          Tester une notification
        </button>
      </CardHeader>

      <CardContent className="space-y-5">
        {testFeedback && (
          <div
            className={cn(
              "rounded-xl border px-3.5 py-2.5 text-xs font-medium",
              testFeedback.ok
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                : "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300",
            )}
          >
            {testFeedback.message}
          </div>
        )}

        <div className="grid gap-4 lg:grid-cols-2">
          {/* Rappels d'hydratation */}
          <div className="space-y-3 rounded-xl border border-border bg-background p-4">
            <div className="flex items-center justify-between gap-2">
              <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold">
                <Droplets className="h-4 w-4 text-cyan-500" />
                Rappels pour boire de l&apos;eau
              </label>
              <input
                type="checkbox"
                checked={settings.waterEnabled}
                onChange={(e) =>
                  updateSettings({ waterEnabled: e.target.checked })
                }
                className="h-4 w-4 accent-primary"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() =>
                  updateSettings({ waterTimes: [...DEFAULT_WATER_TIMES] })
                }
                className="rounded-lg border border-border bg-card px-2.5 py-1 text-[11px] font-medium text-muted-foreground hover:border-primary/40 hover:text-foreground"
              >
                Classique (4x)
              </button>
              <button
                type="button"
                onClick={() =>
                  updateSettings({ waterTimes: [...WATER_PLUS_PRESET] })
                }
                className="rounded-lg border border-border bg-card px-2.5 py-1 text-[11px] font-medium text-muted-foreground hover:border-primary/40 hover:text-foreground"
              >
                Hydratation+ (6x)
              </button>
            </div>

            <div
              className={cn(
                "space-y-2 transition-opacity",
                !settings.waterEnabled && "pointer-events-none opacity-50",
              )}
            >
              {settings.waterTimes.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border px-3 py-2 text-xs text-muted-foreground">
                  Aucun horaire défini. Ajoute au moins une heure ci-dessous.
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  {settings.waterTimes.map((time, idx) => (
                    <div
                      key={`${time}-${idx}`}
                      className="flex items-center justify-between gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5"
                    >
                      <div className="flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 text-cyan-500" />
                        <input
                          type="time"
                          value={time}
                          onChange={(e) =>
                            handleUpdateWaterSlot(idx, e.target.value)
                          }
                          className="bg-transparent text-xs font-semibold tabular-nums outline-none"
                          aria-label={`Horaire hydratation ${idx + 1}`}
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveWaterSlot(idx)}
                        className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-rose-500"
                        aria-label={`Supprimer ${time}`}
                        title="Supprimer cet horaire"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="time"
                  value={newWaterTime}
                  onChange={(e) => setNewWaterTime(e.target.value)}
                  className="rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-semibold tabular-nums outline-none focus:border-primary"
                  aria-label="Nouvel horaire pour boire"
                />
                <button
                  type="button"
                  onClick={handleAddWaterSlot}
                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-semibold hover:bg-muted"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Ajouter une heure
                </button>
              </div>
            </div>
          </div>

          {/* Rappels des repas */}
          <div className="space-y-3 rounded-xl border border-border bg-background p-4">
            <div className="flex items-center justify-between gap-2">
              <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold">
                <Utensils className="h-4 w-4 text-amber-500" />
                Rappels de tes repas
              </label>
              <input
                type="checkbox"
                checked={settings.mealsEnabled}
                onChange={(e) =>
                  updateSettings({ mealsEnabled: e.target.checked })
                }
                className="h-4 w-4 accent-primary"
              />
            </div>

            <div
              className={cn(
                "grid grid-cols-2 gap-2.5 transition-opacity",
                !settings.mealsEnabled && "pointer-events-none opacity-50",
              )}
            >
              {MEAL_FIELDS.map((field) => {
                const isSnack = field.key === "snack";
                const snackDisabled = isSnack && !settings.snackEnabled;
                return (
                  <div
                    key={field.key}
                    className={cn(
                      "rounded-lg border border-border bg-card px-3 py-2",
                      snackDisabled && "opacity-65",
                    )}
                  >
                    <div className="mb-1 flex items-center justify-between gap-1">
                      <span className="text-[11px] font-medium text-muted-foreground">
                        {field.label}
                      </span>
                      {isSnack && (
                        <input
                          type="checkbox"
                          checked={settings.snackEnabled}
                          onChange={(e) =>
                            updateSettings({ snackEnabled: e.target.checked })
                          }
                          title="Activer le rappel collation"
                          className="h-3.5 w-3.5 accent-primary"
                        />
                      )}
                    </div>
                    <input
                      type="time"
                      disabled={snackDisabled}
                      value={settings.mealTimes[field.key]}
                      onChange={(e) =>
                        handleUpdateMealTime(field.key, e.target.value)
                      }
                      className="w-full bg-transparent text-xs font-semibold tabular-nums outline-none disabled:cursor-not-allowed"
                      aria-label={`Heure de rappel ${field.label}`}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Options d'affichage et de persistance */}
        <div className="grid gap-2.5 sm:grid-cols-3">
          <label className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-border bg-background px-3.5 py-2.5 text-xs">
            <span className="flex items-center gap-2 font-medium">
              <CalendarCheck2 className="h-4 w-4 text-primary" />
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

          <label className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-border bg-background px-3.5 py-2.5 text-xs">
            <span className="flex items-center gap-2 font-medium">
              <Pin className="h-4 w-4 text-emerald-500" />
              Carte Live Activity sur l&apos;accueil
            </span>
            <input
              type="checkbox"
              checked={settings.liveBannerEnabled}
              onChange={(e) =>
                updateSettings({ liveBannerEnabled: e.target.checked })
              }
              className="h-4 w-4 accent-primary"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-border bg-background px-3.5 py-2.5 text-xs">
            <span className="flex items-center gap-2 font-medium">
              <BellRing className="h-4 w-4 text-amber-500" />
              Notifications système persistantes
            </span>
            <input
              type="checkbox"
              checked={settings.persistentOsNotifications}
              onChange={(e) =>
                updateSettings({ persistentOsNotifications: e.target.checked })
              }
              className="h-4 w-4 accent-primary"
            />
          </label>
        </div>

        <div className="flex items-start gap-2 rounded-xl bg-muted/50 px-3.5 py-2.5 text-[11px] text-muted-foreground">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
          <p>
            <strong>À savoir sur iPhone :</strong> la carte noire style{" "}
            <em>Live Activity</em> reste épinglée en direct en haut de ton
            accueil dans l&apos;app, et les notifications persistent sur
            l&apos;écran verrouillé une fois EatScanAI ajoutée à l&apos;écran
            d&apos;accueil (Safari réserve les widgets Live Activities natifs
            type BeReal aux apps App Store).
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
