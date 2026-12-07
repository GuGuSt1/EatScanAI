"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  Loader2,
  Mic,
  Square,
  Trash2,
  X,
} from "lucide-react";
import { MEAL_TYPES, type MealType } from "@/modules/diary";
import type { FoodItem } from "@/modules/foods";
import type { ParsedMealResolvedItem } from "@/app/api/ai/parse-meal/route";
import { scaleNutrition } from "@/modules/nutrition";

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

function pickSupportedAudioMime(): string {
  if (typeof MediaRecorder === "undefined") return "audio/mp4";
  const candidates = [
    "audio/mp4",
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/aac",
    "audio/ogg",
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return "";
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const commaIdx = result.indexOf(",");
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error("Lecture audio impossible"));
    reader.readAsDataURL(blob);
  });
}

function formatSeconds(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

/**
 * Assistant vocal façon Siri (MOBILE UNIQUEMENT — désactivé sur PC, aucune saisie clavier).
 * Enregistre directement la voix via MediaRecorder (iPhone Safari/PWA + Android)
 * et envoie l'audio nativement à Gemini 3.5 Flash pour transcription + extraction des aliments.
 */
export function QuickNlMealBar({
  selectedDate,
  defaultMealType,
  onAddFood,
}: QuickNlMealBarProps) {
  const [isMobile, setIsMobile] = useState(false);
  const [siriOpen, setSiriOpen] = useState(false);
  const [phase, setPhase] = useState<"listening" | "analyzing">("listening");
  const [elapsedSec, setElapsedSec] = useState(0);
  const [transcript, setTranscript] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<ParsedMealResolvedItem[]>([]);
  const [mealType, setMealType] = useState<MealType>(defaultMealType);
  const [addedFeedback, setAddedFeedback] = useState(false);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const cancelledRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Détection mobile (totalement désactivé sur PC)
  useEffect(() => {
    const check = () => {
      const ua = navigator.userAgent || "";
      const mobileUa = /iPhone|iPad|iPod|Android|Mobile/i.test(ua);
      const narrow = window.innerWidth < 768;
      setIsMobile(mobileUa || narrow);
    };
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, []);

  function stopTracks() {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }

  useEffect(() => {
    return () => {
      cancelledRef.current = true;
      stopTracks();
    };
  }, []);

  async function analyzeRecordedAudio(blob: Blob, mimeType: string) {
    setPhase("analyzing");
    try {
      const audioBase64 = await blobToBase64(blob);
      const res = await fetch("/api/ai/parse-meal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          audioBase64,
          mimeType: mimeType || blob.type || "audio/mp4",
        }),
      });

      const data = (await res.json()) as {
        error?: string;
        transcript?: string | null;
        mealType?: MealType | null;
        items?: ParsedMealResolvedItem[];
      };

      if (!res.ok || !data.items || data.items.length === 0) {
        setError(
          data.error ??
            "Je n'ai pas reconnu d'aliment. Réessaie en parlant près du micro.",
        );
        setItems([]);
      } else {
        setTranscript(data.transcript ?? null);
        setItems(data.items);
        setMealType(data.mealType ?? defaultMealType);
      }
    } catch {
      setError("Erreur réseau lors de l'analyse vocale.");
    } finally {
      setSiriOpen(false);
      setPhase("listening");
    }
  }

  async function startSiriListening() {
    setError(null);
    setAddedFeedback(false);
    setTranscript(null);
    cancelledRef.current = false;

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setError(
        "Le micro n'est pas accessible sur ce navigateur (vérifie les autorisations Safari/Chrome en HTTPS).",
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const mimeType = pickSupportedAudioMime();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        stopTracks();
        if (cancelledRef.current) return;
        const blob = new Blob(chunksRef.current, {
          type: mimeType || recorder.mimeType || "audio/mp4",
        });
        if (blob.size < 400) {
          setError("Enregistrement trop court. Parle un peu plus longtemps.");
          setSiriOpen(false);
          return;
        }
        void analyzeRecordedAudio(blob, mimeType || recorder.mimeType);
      };

      recorderRef.current = recorder;
      setElapsedSec(0);
      setPhase("listening");
      setSiriOpen(true);
      recorder.start();

      timerRef.current = setInterval(() => {
        setElapsedSec((prev) => {
          if (prev >= 24) {
            // Arrêt automatique à 25s
            if (recorderRef.current?.state === "recording") {
              recorderRef.current.stop();
            }
            return 25;
          }
          return prev + 1;
        });
      }, 1000);
    } catch {
      stopTracks();
      setError(
        "Accès au micro refusé. Autorise le microphone dans les réglages de ton téléphone.",
      );
    }
  }

  function finishListening() {
    if (recorderRef.current && recorderRef.current.state === "recording") {
      recorderRef.current.stop();
    }
  }

  function cancelListening() {
    cancelledRef.current = true;
    if (recorderRef.current && recorderRef.current.state === "recording") {
      recorderRef.current.stop();
    }
    stopTracks();
    setSiriOpen(false);
    setPhase("listening");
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
    setTranscript(null);
    setAddedFeedback(true);
    window.setTimeout(() => setAddedFeedback(false), 2600);
  }

  // Complètement désactivé sur PC
  if (!isMobile) {
    return null;
  }

  const siriOverlay =
    siriOpen && typeof document !== "undefined"
      ? createPortal(
          <div className="fixed inset-0 z-[110] flex flex-col items-center justify-between bg-slate-950/92 px-6 py-12 text-white backdrop-blur-xl">
            <div className="flex w-full items-center justify-between">
              <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-white/80">
                Assistant Vocal EatScanAI
              </span>
              {phase === "listening" && (
                <button
                  type="button"
                  onClick={cancelListening}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white/80 hover:bg-white/20"
                  aria-label="Annuler"
                >
                  <X className="h-5 w-5" />
                </button>
              )}
            </div>

            {/* Orbe animé façon Siri */}
            <div className="flex flex-col items-center gap-7 text-center">
              <div className="relative flex h-44 w-44 items-center justify-center">
                <span className="absolute inset-0 rounded-full bg-gradient-to-tr from-emerald-400/35 via-cyan-400/35 to-indigo-500/35 blur-2xl animate-pulse" />
                <span className="absolute inset-3 rounded-full border border-emerald-400/30 animate-ping" />
                <button
                  type="button"
                  disabled={phase === "analyzing"}
                  onClick={finishListening}
                  aria-label={
                    phase === "listening"
                      ? "Terminer et analyser"
                      : "Analyse en cours"
                  }
                  className="relative flex h-28 w-28 items-center justify-center rounded-full bg-gradient-to-tr from-emerald-500 via-teal-400 to-sky-500 shadow-[0_0_50px_rgba(16,185,129,0.55)] transition-transform active:scale-95 disabled:opacity-80"
                >
                  {phase === "analyzing" ? (
                    <Loader2 className="h-11 w-11 animate-spin text-white" />
                  ) : (
                    <Mic className="h-11 w-11 text-white" />
                  )}
                </button>
              </div>

              <div className="space-y-2">
                <p className="text-xl font-bold tracking-tight">
                  {phase === "listening"
                    ? "Je t'écoute..."
                    : "Analyse de ton repas..."}
                </p>
                {phase === "listening" ? (
                  <>
                    <p className="font-mono text-sm text-emerald-300 tabular-nums">
                      {formatSeconds(elapsedSec)}
                    </p>
                    <p className="max-w-xs text-xs leading-relaxed text-white/65">
                      Ex : « Ce midi j&apos;ai mangé 150g de poulet, 180g de riz
                      basmati et une pomme »
                    </p>
                  </>
                ) : (
                  <p className="max-w-xs text-xs text-white/70">
                    Reconnaissance vocale et calcul des macros en cours...
                  </p>
                )}
              </div>
            </div>

            {/* Action bas d'écran */}
            <div className="w-full max-w-xs">
              {phase === "listening" ? (
                <button
                  type="button"
                  onClick={finishListening}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-white px-5 py-3.5 text-sm font-bold text-slate-950 shadow-lg active:scale-98"
                >
                  <Square className="h-4 w-4 fill-current" />
                  Terminer &amp; analyser
                </button>
              ) : (
                <div className="h-12" />
              )}
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <div className="space-y-3 md:hidden">
      {/* Bouton vocal façon Siri (pas de champ texte) */}
      <button
        type="button"
        onClick={() => void startSiriListening()}
        className="flex w-full items-center justify-between gap-3 rounded-2xl border border-primary/25 bg-gradient-to-r from-primary/10 via-card to-sky-500/10 p-3.5 text-left shadow-xs active:scale-[0.99]"
      >
        <div className="flex items-center gap-3">
          <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-tr from-emerald-500 via-teal-400 to-sky-500 text-white shadow-md">
            <Mic className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-bold text-foreground">
              Dicter mon repas
            </p>
            <p className="text-xs text-muted-foreground">
              Appuie et parle simplement — l&apos;IA remplit ton repas
            </p>
          </div>
        </div>
        <span className="shrink-0 rounded-full bg-primary/15 px-2.5 py-1 text-[11px] font-semibold text-primary">
          Vocal IA
        </span>
      </button>

      {error && (
        <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </p>
      )}

      {addedFeedback && (
        <p className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
          <Check className="h-3.5 w-3.5" />
          Aliments ajoutés au journal !
        </p>
      )}

      {items.length > 0 && (
        <div className="space-y-3 rounded-2xl border border-border bg-card p-3.5 shadow-xs">
          {transcript && (
            <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs italic text-muted-foreground">
              « {transcript} »
            </p>
          )}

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
              onClick={() => {
                setItems([]);
                setTranscript(null);
              }}
              className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label="Fermer"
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

      {siriOverlay}
    </div>
  );
}
