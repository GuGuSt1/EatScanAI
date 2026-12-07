"use client";

import { useEffect, useRef } from "react";
import { useSession } from "@/lib/auth-client";

const KEYS = {
  diary: "eatscanai.diary.v1",
  weeklyPlan: "eatscanai.weekly-plan.v1",
  recipes: "eatscanai.recipes.v1",
  favorites: "eatscanai.favorite-recipes.v1",
  weightLog: "eatscanai.weight-log.v1",
  profile: "eatscanai.profile.v1",
} as const;

const LOCAL_EVENTS = [
  "eatscanai-diary-updated",
  "eatscanai-plan-updated",
  "eatscanai-recipes-updated",
  "eatscanai-favorites-updated",
  "eatscanai-weight-updated",
  "eatscanai-profile-updated",
] as const;

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function collectLocalPayload() {
  return {
    diary: readJson<Record<string, unknown> | null>(KEYS.diary, null),
    weeklyPlan: readJson<unknown[]>(KEYS.weeklyPlan, []),
    recipes: readJson<unknown[]>(KEYS.recipes, []),
    favoriteRecipeIds: readJson<string[]>(KEYS.favorites, []),
    weightLog: readJson<unknown[]>(KEYS.weightLog, []),
    onboardingProfile: readJson<Record<string, unknown> | null>(
      KEYS.profile,
      null,
    ),
  };
}

/**
 * Synchronise automatiquement toutes les données EatScanAI avec PostgreSQL (/api/sync)
 * dès qu'un utilisateur est connecté (PC <-> iPhone).
 */
export function CloudSyncManager() {
  const { data: session } = useSession();
  const userId = session?.user?.id ?? null;
  const hydratedForUserRef = useRef<string | null>(null);
  const applyingCloudRef = useRef(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!userId) {
      hydratedForUserRef.current = null;
      return;
    }

    let cancelled = false;

    async function pushToCloud() {
      try {
        await fetch("/api/sync", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(collectLocalPayload()),
        });
      } catch {
        // Ignore network blips; next change will retry
      }
    }

    async function initialPullOrSeed() {
      if (hydratedForUserRef.current === userId) return;
      try {
        const res = await fetch("/api/sync");
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          state?: {
            diary?: Record<string, unknown> | null;
            weeklyPlan?: unknown[];
            recipes?: unknown[];
            favoriteRecipeIds?: string[];
            weightLog?: unknown[];
            onboardingProfile?: Record<string, unknown> | null;
          } | null;
        };

        hydratedForUserRef.current = userId;

        if (data.state) {
          applyingCloudRef.current = true;
          try {
            if (data.state.diary) {
              window.localStorage.setItem(
                KEYS.diary,
                JSON.stringify(data.state.diary),
              );
            }
            if (Array.isArray(data.state.weeklyPlan)) {
              window.localStorage.setItem(
                KEYS.weeklyPlan,
                JSON.stringify(data.state.weeklyPlan),
              );
            }
            if (Array.isArray(data.state.recipes)) {
              window.localStorage.setItem(
                KEYS.recipes,
                JSON.stringify(data.state.recipes),
              );
            }
            if (Array.isArray(data.state.favoriteRecipeIds)) {
              window.localStorage.setItem(
                KEYS.favorites,
                JSON.stringify(data.state.favoriteRecipeIds),
              );
            }
            if (Array.isArray(data.state.weightLog)) {
              window.localStorage.setItem(
                KEYS.weightLog,
                JSON.stringify(data.state.weightLog),
              );
            }
            if (data.state.onboardingProfile) {
              window.localStorage.setItem(
                KEYS.profile,
                JSON.stringify(data.state.onboardingProfile),
              );
            }
            for (const evt of LOCAL_EVENTS) {
              window.dispatchEvent(new Event(evt));
            }
          } finally {
            setTimeout(() => {
              applyingCloudRef.current = false;
            }, 100);
          }
        } else {
          // Nouveau compte cloud : pousse immédiatement les données locales déjà saisies
          await pushToCloud();
        }
      } catch {
        // Ignore offline errors
      }
    }

    void initialPullOrSeed();

    const schedulePush = () => {
      if (applyingCloudRef.current) return;
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => {
        void pushToCloud();
      }, 800);
    };

    for (const evt of LOCAL_EVENTS) {
      window.addEventListener(evt, schedulePush);
    }

    return () => {
      cancelled = true;
      if (debounceRef.current) clearTimeout(debounceRef.current);
      for (const evt of LOCAL_EVENTS) {
        window.removeEventListener(evt, schedulePush);
      }
    };
  }, [userId]);

  return null;
}
