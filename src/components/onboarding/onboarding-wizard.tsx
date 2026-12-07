"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Droplets,
  Dumbbell,
  Flame,
  Scale,
  Sparkles,
  Target,
  User,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { useDiary } from "@/modules/diary";
import { NUTRIENT_CATALOG } from "@/modules/nutrition";
import {
  DEFAULT_ONBOARDING_INPUT,
  computePersonalizedPlan,
  type BodyFatBracket,
  type DailyNeatLevel,
  type DietaryPreference,
  type GoalPace,
  type OnboardingProfileInput,
  type PrimaryGoal,
  type SleepQuality,
  type Somatotype,
  type StressLevel,
  type TrainingFrequency,
  type TrainingType,
} from "@/modules/onboarding";
import { useOnboardingProfile } from "@/modules/onboarding/use-onboarding-profile";
import { cn } from "@/lib/utils";

const TOTAL_STEPS = 5;

const GOAL_CARDS: Array<{
  id: PrimaryGoal;
  title: string;
  desc: string;
  tag: string;
}> = [
  {
    id: "fat_loss",
    title: "Perdre du gras (Sèche)",
    desc: "Déficit calorique maîtrisé avec protéines élevées pour préserver tes muscles.",
    tag: "Déficit",
  },
  {
    id: "recomp",
    title: "Recomposition corporelle",
    desc: "Affiner la silhouette tout en gagnant en tonicité et masse musculaire.",
    tag: "Équilibre",
  },
  {
    id: "maintenance",
    title: "Maintien & Santé",
    desc: "Stabiliser ton poids et optimiser tes apports en vitamines & minéraux.",
    tag: "Santé",
  },
  {
    id: "lean_bulk",
    title: "Prise de masse propre",
    desc: "Surplus contrôlé pour construire du muscle en limitant la prise de gras.",
    tag: "Surplus",
  },
  {
    id: "performance",
    title: "Performance sportive",
    desc: "Maximiser énergie, récupération musculaire et hydratation.",
    tag: "Sport",
  },
];

const SOMATOTYPE_CARDS: Array<{
  id: Somatotype;
  title: string;
  desc: string;
}> = [
  {
    id: "ectomorph",
    title: "Fin / Longiligne",
    desc: "Ossature fine, métabolisme rapide, prends du poids lentement.",
  },
  {
    id: "mesomorph",
    title: "Athlétique / Moyen",
    desc: "Épaules équilibrées, réponds vite au sport et aux ajustements.",
  },
  {
    id: "endomorph",
    title: "Large / Puissant",
    desc: "Ossature plus large, stockes facilement si excès de glucides.",
  },
];

const BODY_FAT_OPTIONS: Array<{
  id: BodyFatBracket;
  labelMale: string;
  labelFemale: string;
  hint: string;
}> = [
  { id: "very_lean", labelMale: "< 12%", labelFemale: "< 19%", hint: "Très sec / abdos très visibles" },
  { id: "lean", labelMale: "12 – 17%", labelFemale: "19 – 24%", hint: "Athlétique / défini" },
  { id: "average", labelMale: "18 – 24%", labelFemale: "25 – 31%", hint: "Standard / moyen" },
  { id: "above_avg", labelMale: "25 – 31%", labelFemale: "32 – 38%", hint: "Rondeurs visibles" },
  { id: "high", labelMale: "32%+", labelFemale: "39%+", hint: "Surpoids marqué" },
  { id: "unknown", labelMale: "Je ne sais pas", labelFemale: "Je ne sais pas", hint: "Calcul via âge/taille/poids" },
];

const DIET_PREFS: Array<{ id: DietaryPreference; label: string }> = [
  { id: "omnivore", label: "Omnivore" },
  { id: "vegetarian", label: "Végétarien" },
  { id: "vegan", label: "Végan" },
  { id: "pescatarian", label: "Pescétarien" },
  { id: "halal", label: "Halal" },
  { id: "no_pork", label: "Sans porc" },
  { id: "lactose_free", label: "Sans lactose" },
  { id: "gluten_free", label: "Sans gluten" },
  { id: "low_carb", label: "Low-carb" },
];

interface OnboardingWizardProps {
  onComplete?: () => void;
  onSkip?: () => void;
}

export function OnboardingWizard({ onComplete, onSkip }: OnboardingWizardProps) {
  const router = useRouter();
  const { updateGoals } = useDiary();
  const { profile, saveProfile, dismissForSession } = useOnboardingProfile();

  const [step, setStep] = useState(1);
  const [form, setForm] = useState<OnboardingProfileInput>(
    () => profile?.input ?? DEFAULT_ONBOARDING_INPUT,
  );

  const plan = useMemo(() => computePersonalizedPlan(form), [form]);

  function patch(partial: Partial<OnboardingProfileInput>) {
    setForm((prev) => ({ ...prev, ...partial }));
  }

  function toggleDietPref(pref: DietaryPreference) {
    setForm((prev) => {
      const exists = prev.dietaryPreferences.includes(pref);
      if (pref === "omnivore") {
        return { ...prev, dietaryPreferences: ["omnivore"] };
      }
      const withoutOmni = prev.dietaryPreferences.filter((p) => p !== "omnivore");
      const next = exists
        ? withoutOmni.filter((p) => p !== pref)
        : [...withoutOmni, pref];
      return {
        ...prev,
        dietaryPreferences: next.length > 0 ? next : ["omnivore"],
      };
    });
  }

  function handleFinish() {
    saveProfile(form, plan);
    updateGoals(plan.goals);
    if (onComplete) {
      onComplete();
    } else {
      router.push("/");
    }
  }

  function handleSkip() {
    dismissForSession();
    if (onSkip) {
      onSkip();
    } else {
      router.push("/");
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {/* En-tête progression */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
            <Sparkles className="h-3.5 w-3.5" />
            Profil morphologique &amp; objectifs • Étape {step}/{TOTAL_STEPS}
          </span>
          <div className="flex items-center gap-3">
            <span className="hidden items-center gap-1 text-xs text-muted-foreground sm:inline-flex">
              <Clock className="h-3.5 w-3.5" />
              ~45 sec
            </span>
            <button
              type="button"
              onClick={handleSkip}
              className="text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              Passer
            </button>
          </div>
        </div>
        <Progress value={(step / TOTAL_STEPS) * 100} className="h-2" />
      </div>

      <Card className="overflow-hidden">
        <CardContent className="p-6 sm:p-8">
          {/* ÉTAPE 1 : COMPTE & OBJECTIF */}
          {step === 1 && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold tracking-tight">
                  Bienvenue ! Quel est ton objectif ?
                </h1>
                <p className="mt-1 text-sm text-muted-foreground">
                  En 4 étapes rapides (1 clic par choix), on calibre tes calories, macros et micronutriments sur-mesure.
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Ton prénom (optionnel)
                  </label>
                  <div className="relative">
                    <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <input
                      value={form.firstName}
                      onChange={(e) => patch({ firstName: e.target.value })}
                      placeholder="Ex: Augustin"
                      className="w-full rounded-xl border border-border bg-background py-2.5 pl-9 pr-3 text-sm outline-none focus:border-primary"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Email du compte (optionnel)
                  </label>
                  <input
                    type="email"
                    value={form.email ?? ""}
                    onChange={(e) => patch({ email: e.target.value })}
                    placeholder="toi@exemple.fr"
                    className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm outline-none focus:border-primary"
                  />
                </div>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                {GOAL_CARDS.map((card) => {
                  const active = form.primaryGoal === card.id;
                  return (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => patch({ primaryGoal: card.id })}
                      className={cn(
                        "flex flex-col items-start rounded-2xl border p-4 text-left transition-all",
                        active
                          ? "border-primary bg-primary/10 ring-1 ring-primary/30"
                          : "border-border bg-background hover:border-primary/40",
                      )}
                    >
                      <div className="flex w-full items-center justify-between">
                        <span className="text-sm font-bold text-foreground">
                          {card.title}
                        </span>
                        <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                          {card.tag}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {card.desc}
                      </p>
                    </button>
                  );
                })}
              </div>

              {(form.primaryGoal === "fat_loss" ||
                form.primaryGoal === "lean_bulk") && (
                <div className="space-y-2">
                  <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Rythme souhaité
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: "gentle", label: "Doux", sub: "Très tenable" },
                        { id: "balanced", label: "Équilibré", sub: "Recommandé" },
                        { id: "ambitious", label: "Ambitieux", sub: "Plus rapide" },
                      ] as Array<{ id: GoalPace; label: string; sub: string }>
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => patch({ pace: opt.id })}
                        className={cn(
                          "rounded-xl border px-3 py-2.5 text-center transition-all",
                          form.pace === opt.id
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border bg-background text-foreground hover:border-primary/40",
                        )}
                      >
                        <p className="text-sm font-semibold">{opt.label}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {opt.sub}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ÉTAPE 2 : MORPHOLOGIE & MENSURATIONS */}
          {step === 2 && (
            <div className="space-y-6">
              <div>
                <h2 className="text-2xl font-bold tracking-tight">
                  Ta morphologie &amp; mensurations
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Utilisé pour calculer ton métabolisme exact (Katch-McArdle ou Mifflin-St Jeor) et ajuster tes glucides/lipides.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {(
                  [
                    { id: "male", label: "Homme" },
                    { id: "female", label: "Femme" },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => patch({ sex: s.id })}
                    className={cn(
                      "rounded-xl border py-2.5 text-sm font-semibold transition-all",
                      form.sex === s.id
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border bg-background text-foreground hover:border-primary/40",
                    )}
                  >
                    {s.label}
                  </button>
                ))}
              </div>

              {/* Sliders fluides */}
              <div className="grid gap-4 sm:grid-cols-2">
                {[
                  {
                    label: "Âge",
                    value: form.ageYears,
                    unit: "ans",
                    min: 15,
                    max: 80,
                    step: 1,
                    onChange: (v: number) => patch({ ageYears: v }),
                  },
                  {
                    label: "Taille",
                    value: form.heightCm,
                    unit: "cm",
                    min: 140,
                    max: 215,
                    step: 1,
                    onChange: (v: number) => patch({ heightCm: v }),
                  },
                  {
                    label: "Poids actuel",
                    value: form.weightKg,
                    unit: "kg",
                    min: 40,
                    max: 160,
                    step: 0.5,
                    onChange: (v: number) => patch({ weightKg: v }),
                  },
                  {
                    label: "Poids objectif",
                    value: form.targetWeightKg,
                    unit: "kg",
                    min: 40,
                    max: 160,
                    step: 0.5,
                    onChange: (v: number) => patch({ targetWeightKg: v }),
                  },
                ].map((slider) => (
                  <div
                    key={slider.label}
                    className="rounded-2xl border border-border bg-muted/30 p-3.5"
                  >
                    <div className="flex items-baseline justify-between">
                      <span className="text-xs font-medium text-muted-foreground">
                        {slider.label}
                      </span>
                      <span className="tabular-nums text-lg font-bold text-foreground">
                        {slider.value}{" "}
                        <span className="text-xs font-normal text-muted-foreground">
                          {slider.unit}
                        </span>
                      </span>
                    </div>
                    <input
                      type="range"
                      min={slider.min}
                      max={slider.max}
                      step={slider.step}
                      value={slider.value}
                      onChange={(e) => slider.onChange(Number(e.target.value))}
                      className="mt-2 w-full accent-emerald-600"
                    />
                  </div>
                ))}
              </div>

              {/* Ossature / Somatotype */}
              <div className="space-y-2">
                <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Morphologie naturelle
                </label>
                <div className="grid gap-2 sm:grid-cols-3">
                  {SOMATOTYPE_CARDS.map((card) => (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => patch({ somatotype: card.id })}
                      className={cn(
                        "rounded-xl border p-3 text-left transition-all",
                        form.somatotype === card.id
                          ? "border-primary bg-primary/10"
                          : "border-border bg-background hover:border-primary/40",
                      )}
                    >
                      <p className="text-sm font-semibold">{card.title}</p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        {card.desc}
                      </p>
                    </button>
                  ))}
                </div>
              </div>

              {/* Masse grasse visuelle */}
              <div className="space-y-2">
                <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Estimation masse grasse (affine le métabolisme)
                </label>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {BODY_FAT_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => patch({ bodyFatBracket: opt.id })}
                      className={cn(
                        "rounded-xl border px-3 py-2 text-left transition-all",
                        form.bodyFatBracket === opt.id
                          ? "border-primary bg-primary/10"
                          : "border-border bg-background hover:border-primary/40",
                      )}
                    >
                      <p className="text-xs font-bold">
                        {form.sex === "male" ? opt.labelMale : opt.labelFemale}
                      </p>
                      <p className="text-[10px] text-muted-foreground">
                        {opt.hint}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ÉTAPE 3 : ACTIVITÉ & SPORT */}
          {step === 3 && (
            <div className="space-y-6">
              <div>
                <h2 className="text-2xl font-bold tracking-tight">
                  Ton niveau d&apos;activité &amp; sport
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  On distingue ton activité quotidienne (NEAT) de tes séances de sport pour un TDEE ultra-précis.
                </p>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Activité en dehors du sport (travail / trajets)
                </label>
                <div className="grid gap-2.5 sm:grid-cols-3">
                  {(
                    [
                      {
                        id: "desk",
                        title: "Plutôt assis",
                        desc: "Bureau, études, < 5 000 pas/jour",
                      },
                      {
                        id: "mixed",
                        title: "Actif / Debout",
                        desc: "Marche régulière, 6 000 – 10 000 pas",
                      },
                      {
                        id: "physical",
                        title: "Métier physique",
                        desc: "En mouvement constant, > 12 000 pas",
                      },
                    ] as Array<{
                      id: DailyNeatLevel;
                      title: string;
                      desc: string;
                    }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => patch({ neatLevel: opt.id })}
                      className={cn(
                        "rounded-xl border p-3.5 text-left transition-all",
                        form.neatLevel === opt.id
                          ? "border-primary bg-primary/10"
                          : "border-border bg-background hover:border-primary/40",
                      )}
                    >
                      <p className="text-sm font-semibold">{opt.title}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {opt.desc}
                      </p>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Séances de sport par semaine
                </label>
                <div className="grid grid-cols-5 gap-2">
                  {(
                    [
                      { val: 0, label: "0" },
                      { val: 2, label: "1–2" },
                      { val: 4, label: "3–4" },
                      { val: 6, label: "5–6" },
                      { val: 7, label: "7+" },
                    ] as Array<{ val: TrainingFrequency; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.val}
                      type="button"
                      onClick={() =>
                        patch({
                          trainingFrequency: opt.val,
                          trainingType:
                            opt.val === 0
                              ? "none"
                              : form.trainingType === "none"
                                ? "mixed"
                                : form.trainingType,
                        })
                      }
                      className={cn(
                        "rounded-xl border py-3 text-center text-sm font-bold transition-all",
                        form.trainingFrequency === opt.val
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border bg-background hover:border-primary/40",
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {form.trainingFrequency > 0 && (
                <div className="space-y-2">
                  <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Type d&apos;entraînement principal
                  </label>
                  <div className="grid grid-cols-3 gap-2.5">
                    {(
                      [
                        { id: "strength", label: "Musculation / Force" },
                        { id: "cardio", label: "Cardio / Course / Vélo" },
                        { id: "mixed", label: "Mixte / Sports co" },
                      ] as Array<{ id: TrainingType; label: string }>
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => patch({ trainingType: opt.id })}
                        className={cn(
                          "rounded-xl border px-3 py-3 text-center text-xs font-semibold transition-all",
                          form.trainingType === opt.id
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border bg-background hover:border-primary/40",
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ÉTAPE 4 : ALIMENTATION & STYLE DE VIE */}
          {step === 4 && (
            <div className="space-y-6">
              <div>
                <h2 className="text-2xl font-bold tracking-tight">
                  Habitudes alimentaires &amp; récupération
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Ces réglages personnalisent tes cibles de micronutriments (Fer, B12, Magnésium, Oméga-3).
                </p>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Préférences ou contraintes (plusieurs choix possibles)
                </label>
                <div className="flex flex-wrap gap-2">
                  {DIET_PREFS.map((pref) => {
                    const active = form.dietaryPreferences.includes(pref.id);
                    return (
                      <button
                        key={pref.id}
                        type="button"
                        onClick={() => toggleDietPref(pref.id)}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-all",
                          active
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border bg-background text-foreground hover:border-primary/40",
                        )}
                      >
                        {active && <Check className="h-3 w-3" />}
                        {pref.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Nombre de repas par jour
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {([2, 3, 4, 5] as const).map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => patch({ mealsPerDay: n })}
                      className={cn(
                        "rounded-xl border py-2.5 text-center text-sm font-bold transition-all",
                        form.mealsPerDay === n
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border bg-background hover:border-primary/40",
                      )}
                    >
                      {n} repas
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Qualité du sommeil
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: "good", label: "Bon (7–9h)" },
                        { id: "average", label: "Moyen" },
                        { id: "poor", label: "Difficile" },
                      ] as Array<{ id: SleepQuality; label: string }>
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => patch({ sleepQuality: opt.id })}
                        className={cn(
                          "rounded-xl border py-2 text-xs font-medium transition-all",
                          form.sleepQuality === opt.id
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border bg-background hover:border-primary/40",
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Niveau de stress quotidien
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: "low", label: "Calme" },
                        { id: "moderate", label: "Modéré" },
                        { id: "high", label: "Élevé" },
                      ] as Array<{ id: StressLevel; label: string }>
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => patch({ stressLevel: opt.id })}
                        className={cn(
                          "rounded-xl border py-2 text-xs font-medium transition-all",
                          form.stressLevel === opt.id
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border bg-background hover:border-primary/40",
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ÉTAPE 5 : BILAN PERSONNALISÉ */}
          {step === 5 && (
            <div className="space-y-6">
              <div>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Plan calculé sur-mesure
                </span>
                <h2 className="mt-1.5 text-2xl font-bold tracking-tight">
                  {form.firstName.trim()
                    ? `Ton bilan nutritionnel, ${form.firstName.trim()}`
                    : "Ton bilan nutritionnel sur-mesure"}
                </h2>
                <p className="text-sm text-muted-foreground">
                  Basé sur {plan.formulaUsed} • IMC {plan.bmi} ({plan.bmiCategory})
                </p>
              </div>

              {/* Chiffres clés */}
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-2xl border border-primary/30 bg-primary/10 p-4">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-primary">
                    <Flame className="h-4 w-4" />
                    Objectif journalier
                  </div>
                  <p className="mt-1 tabular-nums text-2xl font-extrabold text-foreground">
                    {plan.goals.targetCalories}{" "}
                    <span className="text-sm font-normal text-muted-foreground">
                      kcal
                    </span>
                  </p>
                  <p className="mt-0.5 tabular-nums text-[11px] text-muted-foreground">
                    TDEE {plan.tdee} kcal ({plan.dailyCalorieDelta >= 0 ? "+" : ""}
                    {plan.dailyCalorieDelta} kcal/j)
                  </p>
                </div>

                <div className="rounded-2xl border border-border bg-muted/40 p-4">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                    <Scale className="h-4 w-4 text-emerald-500" />
                    Projection poids
                  </div>
                  <p className="mt-1 tabular-nums text-2xl font-extrabold text-foreground">
                    {plan.estimatedWeeksToGoal
                      ? `~${plan.estimatedWeeksToGoal} sem.`
                      : "Maintien"}
                  </p>
                  <p className="mt-0.5 tabular-nums text-[11px] text-muted-foreground">
                    {form.weightKg} kg → {form.targetWeightKg} kg (
                    {plan.weeklyWeightChangeKg >= 0 ? "+" : ""}
                    {plan.weeklyWeightChangeKg} kg/sem)
                  </p>
                </div>

                <div className="rounded-2xl border border-border bg-muted/40 p-4">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                    <Droplets className="h-4 w-4 text-cyan-500" />
                    Hydratation &amp; Fibres
                  </div>
                  <p className="mt-1 tabular-nums text-2xl font-extrabold text-foreground">
                    {(plan.goals.targetWaterMl / 1000).toFixed(1)} L
                  </p>
                  <p className="mt-0.5 tabular-nums text-[11px] text-muted-foreground">
                    Fibres cibles : {plan.goals.targetFiberG} g / jour
                  </p>
                </div>
              </div>

              {/* Macros */}
              <div className="grid grid-cols-3 gap-3 rounded-2xl border border-border bg-background p-4 text-center tabular-nums">
                <div>
                  <p className="text-xs text-muted-foreground">Protéines</p>
                  <p className="mt-0.5 text-xl font-bold text-emerald-600 dark:text-emerald-400">
                    {plan.goals.targetProteinG} g
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {plan.proteinPerKg} g / kg
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Glucides</p>
                  <p className="mt-0.5 text-xl font-bold text-sky-600 dark:text-sky-400">
                    {plan.goals.targetCarbsG} g
                  </p>
                  <p className="text-[11px] text-muted-foreground">Énergie</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Lipides</p>
                  <p className="mt-0.5 text-xl font-bold text-amber-600 dark:text-amber-400">
                    {plan.goals.targetFatG} g
                  </p>
                  <p className="text-[11px] text-muted-foreground">Hormones</p>
                </div>
              </div>

              {/* Micronutriments prioritaires */}
              <div className="space-y-2">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  <Activity className="h-3.5 w-3.5 text-primary" />
                  Micronutriments prioritaires pour ton profil
                </h3>
                <div className="grid gap-2 sm:grid-cols-2">
                  {plan.priorityMicronutrients.map((m) => {
                    const meta = NUTRIENT_CATALOG[m.key];
                    return (
                      <div
                        key={m.key}
                        className="rounded-xl border border-border bg-muted/30 p-3 text-xs"
                      >
                        <div className="flex items-center justify-between font-semibold">
                          <span>{meta.label}</span>
                          <span className="tabular-nums text-primary">
                            {m.recommendedTarget} {meta.unit}/j
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          {m.reason}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Conseils personnalisés */}
              <div className="space-y-1.5 rounded-2xl bg-primary/5 p-4 text-xs text-foreground">
                <p className="flex items-center gap-1.5 font-semibold text-primary">
                  <Dumbbell className="h-4 w-4" />
                  Recommandations calibrées
                </p>
                {plan.coachInsights.map((tip) => (
                  <p key={tip} className="text-muted-foreground">
                    • {tip}
                  </p>
                ))}
              </div>
            </div>
          )}

          {/* Pied de navigation */}
          <div className="mt-8 flex items-center justify-between border-t border-border pt-5">
            {step > 1 ? (
              <button
                type="button"
                onClick={() => setStep((s) => s - 1)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border px-4 py-2.5 text-sm font-medium text-foreground hover:bg-muted"
              >
                <ArrowLeft className="h-4 w-4" />
                Retour
              </button>
            ) : (
              <div />
            )}

            {step < TOTAL_STEPS ? (
              <button
                type="button"
                onClick={() => setStep((s) => s + 1)}
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow-xs hover:opacity-90"
              >
                Continuer
                <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleFinish}
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow-xs hover:opacity-90"
              >
                <Target className="h-4 w-4" />
                Valider et démarrer mon suivi
              </button>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
