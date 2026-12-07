"use client";

import { useCallback, useEffect, useState } from "react";
import { readAccountItem, writeAccountItem } from "@/lib/account-storage";
import type { WeightEntry } from "./types";

const WEIGHT_STORAGE_KEY = "eatscanai.weight-log.v1";

function readWeightLog(): WeightEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = readAccountItem(WEIGHT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as WeightEntry[]) : [];
  } catch {
    return [];
  }
}

function writeWeightLog(entries: WeightEntry[]) {
  if (typeof window === "undefined") return;
  try {
    writeAccountItem(WEIGHT_STORAGE_KEY, JSON.stringify(entries));
    window.dispatchEvent(new Event("eatscanai-weight-updated"));
  } catch {
    // Ignore quota errors
  }
}

export function useWeightLog() {
  const [weightEntries, setWeightEntries] = useState<WeightEntry[]>([]);

  useEffect(() => {
    const sync = () => setWeightEntries(readWeightLog());
    sync();

    window.addEventListener("storage", sync);
    window.addEventListener("eatscanai-weight-updated", sync);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener("eatscanai-weight-updated", sync);
    };
  }, []);

  const addOrUpdateWeight = useCallback(
    (params: {
      date: string;
      weightKg: number;
      waistCm?: number | null;
      note?: string;
    }) => {
      if (!Number.isFinite(params.weightKg) || params.weightKg <= 0) return;

      setWeightEntries((prev) => {
        const roundedWeight = Math.round(params.weightKg * 10) / 10;
        const existing = prev.find((e) => e.date === params.date);
        const nextEntry: WeightEntry = {
          id: existing?.id ?? crypto.randomUUID(),
          date: params.date,
          weightKg: roundedWeight,
          waistCm:
            params.waistCm && params.waistCm > 0
              ? Math.round(params.waistCm * 10) / 10
              : null,
          note: params.note?.trim() || undefined,
        };

        const next = existing
          ? prev.map((e) => (e.id === existing.id ? nextEntry : e))
          : [...prev, nextEntry];

        next.sort((a, b) => a.date.localeCompare(b.date));
        writeWeightLog(next);
        return next;
      });
    },
    [],
  );

  const removeWeightEntry = useCallback((id: string) => {
    setWeightEntries((prev) => {
      const next = prev.filter((e) => e.id !== id);
      writeWeightLog(next);
      return next;
    });
  }, []);

  return {
    weightEntries,
    addOrUpdateWeight,
    removeWeightEntry,
  };
}
