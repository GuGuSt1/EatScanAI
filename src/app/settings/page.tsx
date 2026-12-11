"use client";

import { useState } from "react";
import Link from "next/link";
import { Calculator, CheckCircle2, Save, Sparkles } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { DevicePermissionsCard } from "@/components/settings/device-permissions-card";
import { NotificationScheduleCard } from "@/components/settings/notification-schedule-card";
import { useDiary, type DietMode } from "@/modules/diary";
import { useOnboardingProfile } from "@/modules/onboarding/use-onboarding-profile";
import {
  computeBmr,
  computeRecommendedWaterMl,
  computeTdee,
  type ActivityLevel,
  type BiologicalSex,
} from "@/modules/nutrition";

export default function SettingsPage() {
  const { goals, updateGoals } = useDiary();
  const { profile } = useOnboardingProfile();

  const [sex, setSex] = useState<BiologicalSex>("male");
  const [age, setAge] = useState("28");
  const [height, setHeight] = useState("178");
  const [weight, setWeight] = useState("76");
  const [activity, setActivity] = useState<ActivityLevel>("moderate");
  const [mode, setMode] = useState<DietMode>(goals.mode);

  const [saved, setSaved] = useState(false);

  function handleAutoCalculate() {
    const w = Number.parseFloat(weight) || 75;
    const h = Number.parseFloat(height) || 175;
    const a = Number.parseFloat(age) || 30;

    const bmr = computeBmr({ sex, weightKg: w, heightCm: h, ageYears: a });
    const tdee = computeTdee(bmr, activity);
    const delta = mode === "deficit" ? -400 : mode === "surplus" ? 300 : 0;
    const targetCalories = Math.max(1200, tdee + delta);

    // Répartition adaptée au régime : protéines élevées (2 g/kg), lipides 0.9 g/kg, reste glucides
    const targetProteinG = Math.round(w * (mode === "deficit" ? 2.0 : 1.8));
    const targetFatG = Math.round(w * 0.85);
    const remainingKcal = Math.max(
      0,
      targetCalories - targetProteinG * 4 - targetFatG * 9,
    );
    const targetCarbsG = Math.round(remainingKcal / 4);
    const targetWaterMl = computeRecommendedWaterMl(w, activity);

    updateGoals({
      mode,
      targetCalories,
      targetProteinG,
      targetCarbsG,
      targetFatG,
      targetWaterMl,
    });
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Objectifs de régime &amp; Nutrition
          </h1>
          <p className="text-sm text-muted-foreground">
            {profile?.completed
              ? `Profil calibré (${profile.plan.formulaUsed}, IMC ${profile.plan.bmi}) — tu peux affiner tes cibles ou refaire le questionnaire.`
              : "Calcule automatiquement tes besoins (Mifflin-St Jeor) ou lance le questionnaire morphologique complet."}
          </p>
        </div>

        <Link
          href="/onboarding"
          className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-xs hover:opacity-90"
        >
          <Sparkles className="h-4 w-4" />
          {profile?.completed
            ? "Refaire le bilan morphologique"
            : "Lancer le questionnaire (~45s)"}
        </Link>
      </div>

      {saved && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm font-medium text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="h-4 w-4" />
          Objectifs mis à jour et appliqués à ton journal.
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Calculatrice BMR/TDEE */}
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Calculator className="h-4 w-4 text-primary" />
              <CardTitle>Calculateur automatique de régime</CardTitle>
            </div>
            <CardDescription>
              Estime ton métabolisme et tes macros selon ton objectif.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium">Sexe</label>
                <select
                  value={sex}
                  onChange={(e) => setSex(e.target.value as BiologicalSex)}
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm"
                >
                  <option value="male">Homme</option>
                  <option value="female">Femme</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Âge (ans)</label>
                <input
                  type="number"
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Taille (cm)</label>
                <input
                  type="number"
                  value={height}
                  onChange={(e) => setHeight(e.target.value)}
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Poids (kg)</label>
                <input
                  type="number"
                  step="0.5"
                  value={weight}
                  onChange={(e) => setWeight(e.target.value)}
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm tabular-nums"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium">
                  Niveau d&apos;activité
                </label>
                <select
                  value={activity}
                  onChange={(e) => setActivity(e.target.value as ActivityLevel)}
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm"
                >
                  <option value="sedentary">Sédentaire</option>
                  <option value="light">Légèrement actif (1-2x/sem)</option>
                  <option value="moderate">Modéré (3-4x/sem)</option>
                  <option value="active">Actif (5-6x/sem)</option>
                  <option value="very_active">Très actif / athlète</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Objectif</label>
                <select
                  value={mode}
                  onChange={(e) => setMode(e.target.value as DietMode)}
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm"
                >
                  <option value="deficit">Perte de poids (-400 kcal)</option>
                  <option value="maintenance">Maintien</option>
                  <option value="surplus">Prise de masse (+300 kcal)</option>
                </select>
              </div>
            </div>

            <button
              type="button"
              onClick={handleAutoCalculate}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:opacity-90"
            >
              <Calculator className="h-4 w-4" />
              Calculer et appliquer mes objectifs
            </button>
          </CardContent>
        </Card>

        {/* Réglage fin manuel */}
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Save className="h-4 w-4 text-primary" />
              <CardTitle>Cibles journalières actives</CardTitle>
            </div>
            <CardDescription>
              Modifie directement n&apos;importe quelle valeur à la main.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-3">
            {[
              {
                label: "Calories (kcal)",
                value: goals.targetCalories,
                onChange: (v: number) => updateGoals({ targetCalories: v }),
              },
              {
                label: "Protéines (g)",
                value: goals.targetProteinG,
                onChange: (v: number) => updateGoals({ targetProteinG: v }),
              },
              {
                label: "Glucides (g)",
                value: goals.targetCarbsG,
                onChange: (v: number) => updateGoals({ targetCarbsG: v }),
              },
              {
                label: "Lipides (g)",
                value: goals.targetFatG,
                onChange: (v: number) => updateGoals({ targetFatG: v }),
              },
              {
                label: "Fibres (g)",
                value: goals.targetFiberG,
                onChange: (v: number) => updateGoals({ targetFiberG: v }),
              },
              {
                label: "Hydratation (ml)",
                value: goals.targetWaterMl,
                onChange: (v: number) => updateGoals({ targetWaterMl: v }),
              },
            ].map((field) => (
              <div key={field.label}>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  {field.label}
                </label>
                <input
                  type="number"
                  min={0}
                  value={field.value}
                  onChange={(e) => {
                    const parsed = Number.parseFloat(e.target.value);
                    if (Number.isFinite(parsed) && parsed >= 0) {
                      field.onChange(parsed);
                    }
                  }}
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm font-semibold tabular-nums outline-none focus:border-primary"
                />
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Paramétrage horaire des rappels & Live Activity */}
      <NotificationScheduleCard />

      {/* Autorisations appareil : Notifications, Micro & Caméra */}
      <DevicePermissionsCard />
    </div>
  );
}
