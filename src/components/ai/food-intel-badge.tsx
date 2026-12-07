"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  Sparkles,
} from "lucide-react";
import type {
  EnrichedFoodIntel,
  EnrichmentStatus,
} from "@/modules/ai-agent";
import { cn } from "@/lib/utils";

const GI_LABELS: Record<EnrichedFoodIntel["glycemicIndex"], string> = {
  low: "IG bas",
  moderate: "IG modéré",
  high: "IG élevé",
  unknown: "IG n/d",
};

const SATIETY_LABELS: Record<EnrichedFoodIntel["satietyIndex"], string> = {
  high: "Satiété forte",
  moderate: "Satiété moyenne",
  low: "Satiété faible",
};

interface FoodIntelBadgeProps {
  status?: EnrichmentStatus;
  intel?: EnrichedFoodIntel | null;
}

export function FoodIntelBadge({ status, intel }: FoodIntelBadgeProps) {
  const [expanded, setExpanded] = useState(false);

  if (status === "loading") {
    return (
      <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-medium text-primary">
        <Loader2 className="h-3 w-3 animate-spin" />
        Agent IA : analyse &amp; enrichissement...
      </div>
    );
  }

  if (!intel) return null;

  const scoreTone =
    intel.dietScore >= 7.5
      ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20"
      : intel.dietScore >= 5
        ? "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20"
        : "bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/20";

  return (
    <div className="mt-1.5">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className={cn(
          "inline-flex flex-wrap items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-opacity hover:opacity-85",
          scoreTone,
        )}
      >
        <Sparkles className="h-3 w-3" />
        <span>Score {intel.dietScore}/10</span>
        <span className="opacity-70">•</span>
        <span>{GI_LABELS[intel.glycemicIndex]}</span>
        <span className="opacity-70">•</span>
        <span>NOVA {intel.novaGroup}</span>
        {intel.enrichedNutrientCount > 0 && (
          <>
            <span className="opacity-70">•</span>
            <span>+{intel.enrichedNutrientCount} micros</span>
          </>
        )}
        {expanded ? (
          <ChevronUp className="h-3 w-3" />
        ) : (
          <ChevronDown className="h-3 w-3" />
        )}
      </button>

      {expanded && (
        <div className="mt-2 space-y-2.5 rounded-xl border border-border bg-muted/40 p-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="inline-flex items-center gap-1 font-semibold text-foreground">
              <Bot className="h-3.5 w-3.5 text-primary" />
              Fiche Agent Nutrition (
              {intel.engine === "gemini" ? "Gemini 2.5" : "Analyse locale"})
            </span>
            <span className="rounded-md bg-background px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
              {SATIETY_LABELS[intel.satietyIndex]}
            </span>
          </div>

          <p className="text-muted-foreground">{intel.summary}</p>

          {intel.strengths.length > 0 && (
            <div className="space-y-1">
              {intel.strengths.map((s) => (
                <div
                  key={s}
                  className="flex items-start gap-1.5 text-emerald-700 dark:text-emerald-400"
                >
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{s}</span>
                </div>
              ))}
            </div>
          )}

          {intel.warnings.length > 0 && (
            <div className="space-y-1">
              {intel.warnings.map((w) => (
                <div
                  key={w}
                  className="flex items-start gap-1.5 text-amber-700 dark:text-amber-300"
                >
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}

          {intel.allergens.length > 0 && (
            <div className="flex flex-wrap items-center gap-1">
              <span className="text-[11px] font-medium text-muted-foreground">
                Allergènes :
              </span>
              {intel.allergens.map((a) => (
                <span
                  key={a}
                  className="rounded bg-background px-1.5 py-0.5 text-[10px] font-medium text-foreground"
                >
                  {a}
                </span>
              ))}
            </div>
          )}

          <div className="rounded-lg bg-primary/5 px-2.5 py-2 text-[11px] text-foreground">
            <strong>Conseil coach :</strong> {intel.coachTip}
          </div>

          {intel.agentSteps.length > 0 && (
            <div className="border-t border-border/60 pt-1.5 text-[10px] text-muted-foreground">
              Étapes agent : {intel.agentSteps.join(" → ")}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
