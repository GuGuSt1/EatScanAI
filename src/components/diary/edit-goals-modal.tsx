"use client";

import { useState } from "react";
import { Check, Pencil, X } from "lucide-react";
import type { DietGoals, DietMode } from "@/modules/diary";
import { cn } from "@/lib/utils";

interface EditGoalsModalProps {
  goals: DietGoals;
  onSave: (updated: Partial<DietGoals>) => void;
  onClose: () => void;
}

const MODE_OPTIONS: Array<{ id: DietMode; label: string }> = [
  { id: "deficit", label: "Déficit (Régime)" },
  { id: "maintenance", label: "Maintien" },
  { id: "surplus", label: "Prise de masse" },
];

export function EditGoalsModal({
  goals,
  onSave,
  onClose,
}: EditGoalsModalProps) {
  const [mode, setMode] = useState<DietMode>(goals.mode);
  const [targetCalories, setTargetCalories] = useState(
    String(goals.targetCalories),
  );
  const [targetProteinG, setTargetProteinG] = useState(
    String(goals.targetProteinG),
  );
  const [targetCarbsG, setTargetCarbsG] = useState(String(goals.targetCarbsG));
  const [targetFatG, setTargetFatG] = useState(String(goals.targetFatG));
  const [targetFiberG, setTargetFiberG] = useState(String(goals.targetFiberG));
  const [targetWaterMl, setTargetWaterMl] = useState(
    String(goals.targetWaterMl),
  );

  const p = Number.parseFloat(targetProteinG) || 0;
  const c = Number.parseFloat(targetCarbsG) || 0;
  const f = Number.parseFloat(targetFatG) || 0;
  const macroKcal = Math.round(p * 4 + c * 4 + f * 9);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsePos = (raw: string, fallback: number) => {
      const val = Number.parseFloat(raw);
      return Number.isFinite(val) && val > 0 ? Math.round(val) : fallback;
    };

    onSave({
      mode,
      targetCalories: parsePos(targetCalories, goals.targetCalories),
      targetProteinG: parsePos(targetProteinG, goals.targetProteinG),
      targetCarbsG: parsePos(targetCarbsG, goals.targetCarbsG),
      targetFatG: parsePos(targetFatG, goals.targetFatG),
      targetFiberG: parsePos(targetFiberG, goals.targetFiberG),
      targetWaterMl: parsePos(targetWaterMl, goals.targetWaterMl),
    });
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md space-y-5 rounded-2xl border border-border bg-card p-5 shadow-xl"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Pencil className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-bold">Modifier mes objectifs</h2>
              <p className="text-xs text-muted-foreground">
                Personnalise directement tes cibles journalières.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label="Fermer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode de régime */}
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-muted-foreground">
            Mode de suivi
          </label>
          <div className="grid grid-cols-3 gap-1.5">
            {MODE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMode(opt.id)}
                className={cn(
                  "rounded-xl border px-2 py-2 text-xs font-semibold transition-colors",
                  mode === opt.id
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border bg-background text-muted-foreground hover:text-foreground",
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Champs objectifs */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Calories (kcal)
            </label>
            <input
              type="number"
              min={500}
              max={10000}
              required
              value={targetCalories}
              onChange={(e) => setTargetCalories(e.target.value)}
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm font-semibold tabular-nums outline-none focus:border-primary"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Protéines (g)
            </label>
            <input
              type="number"
              min={10}
              max={500}
              required
              value={targetProteinG}
              onChange={(e) => setTargetProteinG(e.target.value)}
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm font-semibold tabular-nums outline-none focus:border-primary"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Glucides (g)
            </label>
            <input
              type="number"
              min={0}
              max={1000}
              required
              value={targetCarbsG}
              onChange={(e) => setTargetCarbsG(e.target.value)}
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm font-semibold tabular-nums outline-none focus:border-primary"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Lipides (g)
            </label>
            <input
              type="number"
              min={10}
              max={400}
              required
              value={targetFatG}
              onChange={(e) => setTargetFatG(e.target.value)}
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm font-semibold tabular-nums outline-none focus:border-primary"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Fibres (g)
            </label>
            <input
              type="number"
              min={5}
              max={150}
              required
              value={targetFiberG}
              onChange={(e) => setTargetFiberG(e.target.value)}
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm font-semibold tabular-nums outline-none focus:border-primary"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Hydratation (ml)
            </label>
            <input
              type="number"
              min={500}
              max={8000}
              step={100}
              required
              value={targetWaterMl}
              onChange={(e) => setTargetWaterMl(e.target.value)}
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm font-semibold tabular-nums outline-none focus:border-primary"
            />
          </div>
        </div>

        {/* Cohérence macros <-> calories */}
        <div className="flex items-center justify-between rounded-xl bg-muted/60 px-3 py-2 text-xs">
          <span className="tabular-nums text-muted-foreground">
            Total macros :{" "}
            <strong className="text-foreground">{macroKcal} kcal</strong>
          </span>
          <button
            type="button"
            onClick={() => setTargetCalories(String(macroKcal))}
            className="font-semibold text-primary hover:underline"
          >
            Aligner les kcal
          </button>
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-border px-4 py-2 text-sm font-medium text-muted-foreground hover:bg-muted"
          >
            Annuler
          </button>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90"
          >
            <Check className="h-4 w-4" />
            Enregistrer
          </button>
        </div>
      </form>
    </div>
  );
}
