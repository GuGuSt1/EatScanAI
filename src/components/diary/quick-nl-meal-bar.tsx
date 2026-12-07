"use client";

import { useRef, useState } from "react";
import {
  Check,
  Loader2,
  Mic,
  MicOff,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { MEAL_TYPES, type MealType } from "@/modules/diary";
import type { FoodItem } from "@/modules/foods";
import type { ParsedMealResolvedItem } from "@/app/api/ai/parse-meal/route";
import { scaleNutrition } from "@/modules/nutrition";
import { cn } from "@/lib/utils";

interface QuickNlMealBarProps {
  selectedDate: string;
  defaultMealType: MealType;
  onAddFood: (params: {
    date: string;
    mealType: MealType;
    food: FoodItem;
    quantityGrams: number;
  }) => void;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

export function QuickNlMealBar({
  selectedDate,
  defaultMealType,
  onAddFood,
}: QuickNlMealBarProps) {
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<ParsedMealResolvedItem[]>([]);
  const [mealType, setMealType] = useState<MealType>(defaultMealType);
  const [addedFeedback, setAddedFeedback] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  function toggleVoiceDictation() {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const w = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;

    if (!Ctor) {
      setError(
        "La dictée vocale directe n'est pas supportée sur ce navigateur (sur iPhone, tu peux utiliser le micro du clavier iOS).",
      );
      return;
    }

    setError(null);
    const recognition = new Ctor();
    recognition.lang = "fr-FR";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) {
        setText((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    recognition.onerror = () => {
      setListening(false);
    };
    recognition.onend = () => {
      setListening(false);
    };

    recognitionRef.current = recognition;
    setListening(true);
    try {
      recognition.start();
    } catch {
      setListening(false);
    }
  }

  async function handleParse(e?: React.FormEvent) {
    e?.preventDefault();
    const cleaned = text.trim();
    if (cleaned.length < 2) return;

    setLoading(true);
    setError(null);
    setAddedFeedback(false);

    try {
      const res = await fetch("/api/ai/parse-meal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: cleaned }),
      });

      const data = (await res.json()) as {
        error?: string;
        mealType?: MealType | null;
        items?: ParsedMealResolvedItem[];
      };

      if (!res.ok || !data.items || data.items.length === 0) {
        setError(data.error ?? "Impossible d'analyser cette phrase.");
        setItems([]);
      } else {
        setItems(data.items);
        setMealType(data.mealType ?? defaultMealType);
      }
    } catch {
      setError("Erreur réseau lors de l'analyse IA.");
    } finally {
      setLoading(false);
    }
  }

  function updateQuantity(id: string, grams: number) {
    setItems((prev) =>
      prev.map((item) =>
        item.id === id
          ? { ...item, quantityGrams: Math.max(1, Math.round(grams)) }
          : item,
      ),
    );
  }

  function removeItem(id: string) {
    setItems((prev) => prev.filter((item) => item.id !== id));
  }

  function handleConfirmAddAll() {
    if (items.length === 0) return;
    for (const item of items) {
      onAddFood({
        date: selectedDate,
        mealType,
        food: item.food,
        quantityGrams: item.quantityGrams,
      });
    }
    setItems([]);
    setText("");
    setAddedFeedback(true);
    window.setTimeout(() => setAddedFeedback(false), 2600);
  }

  return (
    <div className="rounded-2xl border border-primary/20 bg-card p-3.5 shadow-xs">
      <form
        onSubmit={handleParse}
        className="flex flex-col gap-2 sm:flex-row sm:items-center"
      >
        <div className="relative flex flex-1 items-center">
          <Sparkles className="pointer-events-none absolute left-3 h-4 w-4 text-primary" />
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Saisie rapide IA : ex. « 2 œufs, 60g flocons d'avoine et un skyr »..."
            className="w-full rounded-xl border border-border bg-background py-2.5 pl-9 pr-11 text-sm outline-none transition-colors placeholder:text-muted-foreground focus:border-primary"
          />
          <button
            type="button"
            onClick={toggleVoiceDictation}
            className={cn(
              "absolute right-2 rounded-lg p-1.5 transition-colors",
              listening
                ? "bg-rose-500 text-white animate-pulse"
                : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
            aria-label={
              listening ? "Arrêter la dictée vocale" : "Dicter mon repas"
            }
            title={listening ? "Écoute en cours..." : "Dicter mon repas"}
          >
            {listening ? (
              <MicOff className="h-4 w-4" />
            ) : (
              <Mic className="h-4 w-4" />
            )}
          </button>
        </div>

        <button
          type="submit"
          disabled={loading || text.trim().length < 2}
          className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-xs hover:opacity-90 disabled:opacity-50"
        >
          {loading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Sparkles className="h-4 w-4" />
          )}
          {loading ? "Analyse..." : "Analyser"}
        </button>
      </form>

      {error && (
        <p className="mt-2 text-xs text-rose-600 dark:text-rose-400">{error}</p>
      )}

      {addedFeedback && (
        <p className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
          <Check className="h-3.5 w-3.5" />
          Aliments ajoutés au journal !
        </p>
      )}

      {items.length > 0 && (
        <div className="mt-3 space-y-3 rounded-xl border border-border bg-muted/30 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-foreground">
                {items.length} aliment{items.length > 1 ? "s" : ""} reconnu
                {items.length > 1 ? "s" : ""}
              </span>
              <select
                value={mealType}
                onChange={(e) => setMealType(e.target.value as MealType)}
                className="rounded-lg border border-border bg-background px-2 py-1 text-xs font-medium outline-none focus:border-primary"
                aria-label="Repas cible"
              >
                {MEAL_TYPES.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() => setItems([])}
              className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label="Fermer la prévisualisation"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <ul className="divide-y divide-border/70">
            {items.map((item) => {
              const scaled = scaleNutrition(
                item.food.nutritionPer100g,
                item.quantityGrams,
              );
              return (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-foreground">
                      {item.food.name}
                    </p>
                    <p className="text-[11px] text-muted-foreground tabular-nums">
                      {item.matchedSource} • {scaled.calories} kcal • P{" "}
                      {scaled.protein}g • G {scaled.carbs}g • L {scaled.fat}g
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={1}
                      max={3000}
                      value={item.quantityGrams}
                      onChange={(e) =>
                        updateQuantity(
                          item.id,
                          Number.parseFloat(e.target.value) || 1,
                        )
                      }
                      className="w-20 rounded-lg border border-border bg-background px-2 py-1 text-right text-xs font-semibold tabular-nums outline-none focus:border-primary"
                    />
                    <span className="text-xs text-muted-foreground">
                      {item.food.baseUnit}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeItem(item.id)}
                      className="rounded-lg p-1 text-muted-foreground hover:bg-rose-500/10 hover:text-rose-600"
                      aria-label={`Retirer ${item.food.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleConfirmAddAll}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground shadow-xs hover:opacity-90"
            >
              <Check className="h-3.5 w-3.5" />
              Tout ajouter au repas
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
