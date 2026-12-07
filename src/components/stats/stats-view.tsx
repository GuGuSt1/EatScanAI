"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Droplets,
  Flame,
  Loader2,
  Plus,
  Scale,
  Sparkles,
  Target,
  Trash2,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import {
  computePeriodAnalytics,
  computeWeightSummary,
  useWeightLog,
  type WeightEntry,
} from "@/modules/analytics";
import { formatLocalDateIso, useDiary } from "@/modules/diary";
import { computeMacroDistribution } from "@/modules/nutrition";
import { useOnboardingProfile } from "@/modules/onboarding/use-onboarding-profile";
import { cn } from "@/lib/utils";

type PeriodDays = 7 | 14 | 30;

/**
 * Courbe SVG propre d'évolution du poids avec ligne pointillée de poids cible.
 */
function WeightLineChart({
  entries,
  targetWeightKg,
}: {
  entries: WeightEntry[];
  targetWeightKg?: number | null;
}) {
  if (entries.length === 0) {
    return (
      <div className="flex h-44 items-center justify-center rounded-xl border border-dashed border-border text-xs text-muted-foreground">
        Ajoute ta première pesée ci-dessus pour afficher ta courbe de poids.
      </div>
    );
  }

  const recent = entries.slice(-20);
  const weights = recent.map((e) => e.weightKg);
  if (targetWeightKg && targetWeightKg > 0) weights.push(targetWeightKg);

  const rawMin = Math.min(...weights);
  const rawMax = Math.max(...weights);
  const pad = Math.max(0.8, (rawMax - rawMin) * 0.2);
  const minY = rawMin - pad;
  const maxY = rawMax + pad;
  const spanY = Math.max(0.1, maxY - minY);

  const W = 560;
  const H = 180;
  const padX = 36;
  const padY = 18;
  const plotW = W - padX * 2;
  const plotH = H - padY * 2;

  const toX = (idx: number) =>
    recent.length === 1
      ? padX + plotW / 2
      : padX + (idx / (recent.length - 1)) * plotW;
  const toY = (val: number) => padY + plotH - ((val - minY) / spanY) * plotH;

  const points = recent.map((e, idx) => ({
    x: toX(idx),
    y: toY(e.weightKg),
    entry: e,
  }));

  const polyline = points.map((p) => `${p.x},${p.y}`).join(" ");
  const areaPath =
    points.length > 1
      ? `M ${points[0]!.x},${padY + plotH} L ${points.map((p) => `${p.x},${p.y}`).join(" L ")} L ${points[points.length - 1]!.x},${padY + plotH} Z`
      : "";

  const targetY =
    targetWeightKg && targetWeightKg > 0 ? toY(targetWeightKg) : null;

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-48 w-full min-w-[340px]"
        role="img"
        aria-label="Courbe d'évolution du poids"
      >
        <defs>
          <linearGradient id="weightAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#10b981" stopOpacity="0.25" />
            <stop offset="100%" stopColor="#10b981" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {/* Grille horizontale légère */}
        {[0, 0.5, 1].map((ratio) => {
          const y = padY + plotH * ratio;
          const labelVal = (maxY - spanY * ratio).toFixed(1);
          return (
            <g key={ratio}>
              <line
                x1={padX}
                y1={y}
                x2={W - padX}
                y2={y}
                stroke="currentColor"
                strokeOpacity="0.1"
                strokeDasharray="3 3"
              />
              <text
                x={padX - 6}
                y={y + 3}
                textAnchor="end"
                className="fill-muted-foreground text-[10px]"
              >
                {labelVal}
              </text>
            </g>
          );
        })}

        {/* Ligne objectif poids */}
        {targetY !== null && targetWeightKg && (
          <g>
            <line
              x1={padX}
              y1={targetY}
              x2={W - padX}
              y2={targetY}
              stroke="#059669"
              strokeWidth="1.5"
              strokeDasharray="5 4"
            />
            <text
              x={W - padX}
              y={targetY - 5}
              textAnchor="end"
              className="fill-emerald-600 text-[10px] font-semibold dark:fill-emerald-400"
            >
              Objectif {targetWeightKg} kg
            </text>
          </g>
        )}

        {/* Aire sous la courbe */}
        {areaPath && <path d={areaPath} fill="url(#weightAreaGrad)" />}

        {/* Courbe */}
        {points.length > 1 && (
          <polyline
            fill="none"
            stroke="#059669"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={polyline}
          />
        )}

        {/* Points & dates */}
        {points.map((p, idx) => (
          <g key={p.entry.id}>
            <circle
              cx={p.x}
              cy={p.y}
              r="4"
              fill="#059669"
              stroke="#ffffff"
              strokeWidth="1.5"
            >
              <title>
                {p.entry.date} : {p.entry.weightKg} kg
              </title>
            </circle>
            {(idx === 0 ||
              idx === points.length - 1 ||
              points.length <= 7) && (
              <text
                x={p.x}
                y={H - 4}
                textAnchor="middle"
                className="fill-muted-foreground text-[9px]"
              >
                {p.entry.date.slice(5).split("-").reverse().join("/")}
              </text>
            )}
          </g>
        ))}
      </svg>
    </div>
  );
}

export function StatsView() {
  const { entries, waterByDate, goals, todayIso, updateGoals } = useDiary();
  const { profile } = useOnboardingProfile();
  const { weightEntries, addOrUpdateWeight, removeWeightEntry } =
    useWeightLog();

  const [period, setPeriod] = useState<PeriodDays>(7);
  const [weightInput, setWeightInput] = useState("");
  const [waistInput, setWaistInput] = useState("");
  const [weightDateOverride, setWeightDateOverride] = useState<string | null>(
    null,
  );
  const [toast, setToast] = useState<string | null>(null);

  // Agent #4 : Coach Bilan & Ajustement IA
  const [coachLoading, setCoachLoading] = useState(false);
  const [coachError, setCoachError] = useState<string | null>(null);
  const [coachApplied, setCoachApplied] = useState(false);
  const [coachReview, setCoachReview] = useState<{
    headline: string;
    diagnosis: string;
    actionPlan: string[];
    recommendedFoods: string[];
    suggestedGoalPatch?: {
      targetCalories?: number;
      targetProteinG?: number;
      targetWaterMl?: number;
    } | null;
  } | null>(null);

  const weightDate = weightDateOverride ?? todayIso;

  function notify(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 2500);
  }

  const analytics = useMemo(
    () =>
      computePeriodAnalytics({
        endDateIso: todayIso || "2026-12-07",
        daysCount: period,
        entries,
        waterByDate,
        goals,
      }),
    [todayIso, period, entries, waterByDate, goals],
  );

  const weightSummary = useMemo(
    () =>
      computeWeightSummary(weightEntries, {
        heightCm: profile?.input.heightCm ?? null,
        targetWeightKg: profile?.input.targetWeightKg ?? null,
      }),
    [weightEntries, profile],
  );

  const macroDist = useMemo(
    () => computeMacroDistribution(analytics.avgTotals),
    [analytics.avgTotals],
  );

  const maxChartCalories = useMemo(() => {
    const maxData = Math.max(
      goals.targetCalories,
      ...analytics.dailyPoints.map((p) => p.calories),
    );
    return Math.max(1000, Math.ceil(maxData / 200) * 200);
  }, [analytics.dailyPoints, goals.targetCalories]);

  function handleAddWeight(e: React.FormEvent) {
    e.preventDefault();
    const w = Number.parseFloat(weightInput.replace(",", "."));
    if (!Number.isFinite(w) || w < 25 || w > 300) return;

    const waist = waistInput.trim()
      ? Number.parseFloat(waistInput.replace(",", "."))
      : null;

    addOrUpdateWeight({
      date: weightDate || formatLocalDateIso(),
      weightKg: w,
      waistCm: waist,
    });
    setWeightInput("");
    setWaistInput("");
    notify(`Pesée enregistrée : ${w} kg !`);
  }

  async function handleRunCoachReview() {
    setCoachLoading(true);
    setCoachError(null);
    setCoachApplied(false);
    try {
      const res = await fetch("/api/ai/coach-review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          periodDays: period,
          trackedDaysCount: analytics.trackedDaysCount,
          goals,
          avgCalories: analytics.avgCalories,
          avgProtein: analytics.avgProtein,
          avgCarbs: analytics.avgCarbs,
          avgFat: analytics.avgFat,
          avgWaterMl: analytics.avgWaterMl,
          weightDeltaKg: weightSummary.deltaFromStartKg,
          weeklyWeightRateKg: weightSummary.weeklyRateKg,
          deficiencies: analytics.deficiencies.map((d) => d.label),
          excesses: analytics.excesses.map((e) => e.label),
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        headline?: string;
        diagnosis?: string;
        actionPlan?: string[];
        recommendedFoods?: string[];
        suggestedGoalPatch?: {
          targetCalories?: number;
          targetProteinG?: number;
          targetWaterMl?: number;
        } | null;
      };
      if (!res.ok || !data.headline || !data.diagnosis) {
        setCoachError(data.error ?? "Impossible de générer le bilan IA.");
      } else {
        setCoachReview({
          headline: data.headline,
          diagnosis: data.diagnosis,
          actionPlan: data.actionPlan ?? [],
          recommendedFoods: data.recommendedFoods ?? [],
          suggestedGoalPatch: data.suggestedGoalPatch ?? null,
        });
      }
    } catch {
      setCoachError("Erreur réseau lors de l'analyse du Coach IA.");
    } finally {
      setCoachLoading(false);
    }
  }

  function handleApplyGoalPatch() {
    if (!coachReview?.suggestedGoalPatch) return;
    updateGoals(coachReview.suggestedGoalPatch);
    setCoachApplied(true);
    notify("Objectifs ajustés selon la recommandation du Coach IA !");
  }

  return (
    <div className="space-y-6">
      {/* En-tête + période */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Statistiques &amp; suivi du poids
          </h1>
          <p className="text-sm text-muted-foreground">
            Analyse ta courbe de poids, ta régularité calorique, tes macros et tes micronutriments.
          </p>
        </div>

        <div className="inline-flex self-start rounded-xl border border-border bg-card p-1 sm:self-auto">
          {([7, 14, 30] as PeriodDays[]).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setPeriod(d)}
              className={cn(
                "rounded-lg px-3 py-1 text-xs font-semibold transition-colors",
                period === d
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {d}j
            </button>
          ))}
        </div>
      </div>

      {toast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm font-medium text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* 4 KPIs principaux */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardDescription>Poids actuel</CardDescription>
              <Scale className="h-4 w-4 text-primary" />
            </div>
            <CardTitle className="tabular-nums text-2xl">
              {weightSummary.latest
                ? `${weightSummary.latest.weightKg} kg`
                : profile?.input.weightKg
                  ? `${profile.input.weightKg} kg`
                  : "—"}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground tabular-nums">
            {weightSummary.deltaFromStartKg !== null &&
            weightEntries.length >= 2 ? (
              <span
                className={cn(
                  "inline-flex items-center gap-1 font-medium",
                  weightSummary.deltaFromStartKg <= 0
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-amber-600",
                )}
              >
                {weightSummary.deltaFromStartKg <= 0 ? (
                  <TrendingDown className="h-3.5 w-3.5" />
                ) : (
                  <TrendingUp className="h-3.5 w-3.5" />
                )}
                {weightSummary.deltaFromStartKg > 0 ? "+" : ""}
                {weightSummary.deltaFromStartKg} kg depuis le début
              </span>
            ) : weightSummary.currentBmi ? (
              <span>IMC actuel : {weightSummary.currentBmi}</span>
            ) : (
              <span>Enregistre ta 1re pesée ci-dessous</span>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardDescription>Moyenne ({period}j)</CardDescription>
              <Flame className="h-4 w-4 text-orange-500" />
            </div>
            <CardTitle className="tabular-nums text-2xl">
              {analytics.avgCalories}{" "}
              <span className="text-sm font-normal text-muted-foreground">
                kcal/j
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground tabular-nums">
            Objectif : {goals.targetCalories} kcal • {analytics.trackedDaysCount}{" "}
            jour(s) renseigné(s)
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardDescription>Régularité &amp; Série</CardDescription>
              <Target className="h-4 w-4 text-emerald-500" />
            </div>
            <CardTitle className="tabular-nums text-2xl">
              {analytics.currentStreak}{" "}
              <span className="text-sm font-normal text-muted-foreground">
                jour(s) de suite
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground tabular-nums">
            {analytics.daysOnCalorieTarget} / {analytics.trackedDaysCount || 0}{" "}
            jours dans la cible (±10%)
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardDescription>Hydratation moyenne</CardDescription>
              <Droplets className="h-4 w-4 text-cyan-500" />
            </div>
            <CardTitle className="tabular-nums text-2xl">
              {(analytics.avgWaterMl / 1000).toFixed(2)}{" "}
              <span className="text-sm font-normal text-muted-foreground">
                L/j
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground tabular-nums">
            Objectif : {(goals.targetWaterMl / 1000).toFixed(1)} L / jour
          </CardContent>
        </Card>
      </div>

      {/* AGENT #4 : COACH BILAN & AJUSTEMENT AUTOMATIQUE */}
      <Card className="border-primary/25 bg-gradient-to-br from-primary/5 via-card to-card">
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary">
              <Sparkles className="h-3.5 w-3.5" />
              Coach IA — Bilan &amp; Ajustement
            </div>
            <CardTitle className="mt-1.5 text-base">
              Analyse croisée poids, calories &amp; micronutriments ({period}j)
            </CardTitle>
            <CardDescription>
              Détecte les plateaux, les carences récurrentes et propose un
              ajustement précis de tes objectifs.
            </CardDescription>
          </div>
          <button
            type="button"
            disabled={coachLoading}
            onClick={handleRunCoachReview}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground shadow-xs hover:opacity-90 disabled:opacity-60"
          >
            {coachLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            {coachLoading
              ? "Analyse en cours..."
              : coachReview
                ? "Actualiser le bilan"
                : "Analyser mes stats"}
          </button>
        </CardHeader>

        {(coachError || coachReview) && (
          <CardContent className="space-y-4">
            {coachError && (
              <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
                {coachError}
              </p>
            )}

            {coachReview && (
              <div className="space-y-4">
                <div className="rounded-xl border border-border bg-background p-4">
                  <h3 className="text-sm font-bold text-foreground">
                    {coachReview.headline}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    {coachReview.diagnosis}
                  </p>

                  {coachReview.actionPlan.length > 0 && (
                    <ul className="mt-3 space-y-1.5">
                      {coachReview.actionPlan.map((step, i) => (
                        <li
                          key={i}
                          className="flex items-start gap-2 text-xs text-foreground"
                        >
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                          <span>{step}</span>
                        </li>
                      ))}
                    </ul>
                  )}

                  {coachReview.recommendedFoods.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5 pt-2 border-t border-border/60">
                      {coachReview.recommendedFoods.map((food) => (
                        <span
                          key={food}
                          className="rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-medium text-primary"
                        >
                          {food}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {coachReview.suggestedGoalPatch && (
                  <div className="flex flex-col gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-0.5">
                      <p className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                        Ajustement d&apos;objectif recommandé
                      </p>
                      <p className="text-xs text-emerald-700/90 dark:text-emerald-400 tabular-nums">
                        {[
                          coachReview.suggestedGoalPatch.targetCalories
                            ? `${coachReview.suggestedGoalPatch.targetCalories} kcal/j`
                            : null,
                          coachReview.suggestedGoalPatch.targetProteinG
                            ? `${coachReview.suggestedGoalPatch.targetProteinG} g protéines/j`
                            : null,
                          coachReview.suggestedGoalPatch.targetWaterMl
                            ? `${(coachReview.suggestedGoalPatch.targetWaterMl / 1000).toFixed(1)} L eau/j`
                            : null,
                        ]
                          .filter(Boolean)
                          .join(" • ")}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={coachApplied}
                      onClick={handleApplyGoalPatch}
                      className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-70"
                    >
                      <Check className="h-3.5 w-3.5" />
                      {coachApplied
                        ? "Ajustement appliqué"
                        : "Appliquer l'ajustement"}
                    </button>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        )}
      </Card>

      {/* SUIVI DU POIDS & COURBE */}
      <Card>
        <CardHeader>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>Évolution du poids &amp; mensurations</CardTitle>
              <CardDescription>
                {weightSummary.deltaToTargetKg !== null
                  ? `Écart à ton objectif (${profile?.input.targetWeightKg} kg) : ${weightSummary.deltaToTargetKg > 0 ? "+" : ""}${weightSummary.deltaToTargetKg} kg`
                  : "Pèse-toi régulièrement (le matin à jeun) pour suivre ta vraie tendance."}
                {weightSummary.weeklyRateKg !== null
                  ? ` • Rythme : ${weightSummary.weeklyRateKg > 0 ? "+" : ""}${weightSummary.weeklyRateKg} kg/sem`
                  : ""}
              </CardDescription>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-5">
          {/* Formulaire express de pesée */}
          <form
            onSubmit={handleAddWeight}
            className="flex flex-wrap items-end gap-2.5 rounded-2xl bg-muted/40 p-3.5"
          >
            <div>
              <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
                Poids (kg) *
              </label>
              <input
                type="number"
                step="0.1"
                min={25}
                max={300}
                required
                value={weightInput}
                onChange={(e) => setWeightInput(e.target.value)}
                placeholder="Ex: 76.4"
                className="w-28 rounded-xl border border-border bg-background px-3 py-2 text-sm font-semibold tabular-nums outline-none focus:border-primary"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
                Tour de taille (cm, opt.)
              </label>
              <input
                type="number"
                step="0.5"
                min={40}
                max={200}
                value={waistInput}
                onChange={(e) => setWaistInput(e.target.value)}
                placeholder="Ex: 82"
                className="w-32 rounded-xl border border-border bg-background px-3 py-2 text-sm tabular-nums outline-none focus:border-primary"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
                Date
              </label>
              <input
                type="date"
                value={weightDate}
                onChange={(e) => setWeightDateOverride(e.target.value)}
                className="rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
              />
            </div>

            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90"
            >
              <Plus className="h-4 w-4" />
              Enregistrer la pesée
            </button>
          </form>

          {/* Courbe SVG */}
          <WeightLineChart
            entries={weightEntries}
            targetWeightKg={profile?.input.targetWeightKg ?? null}
          />

          {/* Dernières pesées */}
          {weightEntries.length > 0 && (
            <div className="space-y-1.5 border-t border-border/60 pt-3">
              <p className="text-xs font-semibold text-muted-foreground">
                Dernières pesées
              </p>
              <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                {[...weightEntries]
                  .reverse()
                  .slice(0, 6)
                  .map((entry) => (
                    <div
                      key={entry.id}
                      className="flex items-center justify-between rounded-xl border border-border bg-background px-3 py-2 text-xs"
                    >
                      <div className="tabular-nums">
                        <span className="font-bold text-foreground">
                          {entry.weightKg} kg
                        </span>
                        {entry.waistCm ? (
                          <span className="ml-2 text-muted-foreground">
                            • {entry.waistCm} cm
                          </span>
                        ) : null}
                        <span className="ml-2 text-muted-foreground">
                          ({entry.date})
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeWeightEntry(entry.id)}
                        className="rounded-md p-1 text-muted-foreground hover:bg-rose-500/10 hover:text-rose-600"
                        aria-label="Supprimer cette pesée"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* CALORIES QUOTIDIENNES + RÉPARTITION MACROS */}
      <div className="grid gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>Calories sur les {period} derniers jours</CardTitle>
            <CardDescription>
              Ligne pointillée = objectif ({goals.targetCalories} kcal). Vert = dans la cible, rouge = dépassé.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="relative flex h-48 items-end gap-1.5 pt-4">
              {/* Ligne objectif */}
              <div
                className="pointer-events-none absolute inset-x-0 border-t-2 border-dashed border-primary/60"
                style={{
                  bottom: `${Math.min(100, (goals.targetCalories / maxChartCalories) * 100)}%`,
                }}
              />

              {analytics.dailyPoints.map((pt) => {
                const heightPct = Math.min(
                  100,
                  (pt.calories / maxChartCalories) * 100,
                );
                const over = pt.calories > goals.targetCalories * 1.05;
                return (
                  <div
                    key={pt.date}
                    className="group relative flex h-full flex-1 flex-col items-center justify-end gap-1"
                    title={`${pt.date} : ${pt.calories} kcal (P ${pt.protein}g • G ${pt.carbs}g • L ${pt.fat}g)`}
                  >
                    <div
                      className={cn(
                        "w-full rounded-t-md transition-all",
                        !pt.hasData
                          ? "h-1 bg-muted"
                          : over
                            ? "bg-rose-500/85 group-hover:bg-rose-500"
                            : "bg-emerald-500/85 group-hover:bg-emerald-500",
                      )}
                      style={pt.hasData ? { height: `${Math.max(4, heightPct)}%` } : undefined}
                    />
                    {(period <= 14 ||
                      analytics.dailyPoints.indexOf(pt) % 5 === 0) && (
                      <span className="tabular-nums text-[9px] text-muted-foreground">
                        {pt.shortLabel}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Moyenne des macros ({period}j)</CardTitle>
            <CardDescription>
              Répartition énergétique moyenne sur les jours suivis.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Barre segmentée */}
            <div className="flex h-3 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="bg-emerald-500"
                style={{ width: `${macroDist.proteinPct}%` }}
                title={`Protéines ${macroDist.proteinPct}%`}
              />
              <div
                className="bg-sky-500"
                style={{ width: `${macroDist.carbsPct}%` }}
                title={`Glucides ${macroDist.carbsPct}%`}
              />
              <div
                className="bg-amber-500"
                style={{ width: `${macroDist.fatPct}%` }}
                title={`Lipides ${macroDist.fatPct}%`}
              />
            </div>

            <div className="space-y-2.5 text-xs tabular-nums">
              {[
                {
                  label: "Protéines",
                  avg: analytics.avgProtein,
                  target: goals.targetProteinG,
                  pctEnergy: macroDist.proteinPct,
                  color: "bg-emerald-500",
                },
                {
                  label: "Glucides",
                  avg: analytics.avgCarbs,
                  target: goals.targetCarbsG,
                  pctEnergy: macroDist.carbsPct,
                  color: "bg-sky-500",
                },
                {
                  label: "Lipides",
                  avg: analytics.avgFat,
                  target: goals.targetFatG,
                  pctEnergy: macroDist.fatPct,
                  color: "bg-amber-500",
                },
                {
                  label: "Fibres",
                  avg: analytics.avgFiber,
                  target: goals.targetFiberG,
                  pctEnergy: null,
                  color: "bg-primary",
                },
              ].map((m) => (
                <div key={m.label} className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-foreground">
                      {m.label}
                      {m.pctEnergy !== null ? ` (${m.pctEnergy}%)` : ""}
                    </span>
                    <span className="text-muted-foreground">
                      <strong className="text-foreground">{m.avg} g</strong> /{" "}
                      {m.target} g
                    </span>
                  </div>
                  <Progress
                    value={m.target > 0 ? (m.avg / m.target) * 100 : 0}
                    className="h-1.5"
                    indicatorClassName={m.color}
                  />
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* RADAR MICRONUTRIMENTS : POINTS FORTS / CARENCES / EXCÈS */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="h-4 w-4" />
              Points forts (≥ 80% VNR)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {analytics.strengths.length === 0 ? (
              <p className="text-muted-foreground">
                Ajoute des repas dans ton Journal pour voir tes points forts.
              </p>
            ) : (
              analytics.strengths.map((item) => (
                <div
                  key={item.key}
                  className="flex items-center justify-between rounded-lg bg-emerald-500/10 px-2.5 py-1.5 tabular-nums"
                >
                  <span className="font-medium">{item.label}</span>
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                    {item.avgValue} {item.unit} ({item.pct}%)
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm text-amber-700 dark:text-amber-300">
              <AlertTriangle className="h-4 w-4" />
              Apports faibles (&lt; 60% VNR)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {analytics.deficiencies.length === 0 ? (
              <p className="text-muted-foreground">
                Aucune carence marquée détectée sur cette période.
              </p>
            ) : (
              analytics.deficiencies.map((item) => (
                <div
                  key={item.key}
                  className="flex items-center justify-between rounded-lg bg-amber-500/10 px-2.5 py-1.5 tabular-nums"
                >
                  <span className="font-medium">{item.label}</span>
                  <span className="font-semibold text-amber-700 dark:text-amber-300">
                    {item.avgValue} / {item.targetValue} {item.unit} ({item.pct}
                    %)
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm text-rose-700 dark:text-rose-400">
              <AlertTriangle className="h-4 w-4" />
              Plafonds dépassés (&gt; 100%)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {analytics.excesses.length === 0 ? (
              <p className="text-muted-foreground">
                Aucun excès (sodium, sucres, graisses saturées) sur la période.
              </p>
            ) : (
              analytics.excesses.map((item) => (
                <div
                  key={item.key}
                  className="flex items-center justify-between rounded-lg bg-rose-500/10 px-2.5 py-1.5 tabular-nums"
                >
                  <span className="font-medium">{item.label}</span>
                  <span className="font-semibold text-rose-700 dark:text-rose-400">
                    {item.avgValue} / {item.targetValue} {item.unit} ({item.pct}
                    %)
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
