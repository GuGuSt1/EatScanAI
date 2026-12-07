"use client";

import { useEffect, useRef } from "react";
import { useSession } from "@/lib/auth-client";
import {
  broadcastAccountStorageRefresh,
  readAccountJson,
  setActiveStorageUser,
  writeAccountJson,
} from "@/lib/account-storage";
import { DEFAULT_DIET_GOALS } from "@/modules/diary";
import type {
  ComputedNutritionPlan,
  OnboardingProfileInput,
} from "@/modules/onboarding";

const PENDING_ONBOARDING_KEY = "eatscanai.pending-onboarding.v1";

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

function collectAccountPayload() {
  return {
    diary: readAccountJson<Record<string, unknown> | null>(KEYS.diary, null),
    weeklyPlan: readAccountJson<unknown[]>(KEYS.weeklyPlan, []),
    recipes: readAccountJson<unknown[]>(KEYS.recipes, []),
    favoriteRecipeIds: readAccountJson<string[]>(KEYS.favorites, []),
    weightLog: readAccountJson<unknown[]>(KEYS.weightLog, []),
    onboardingProfile: readAccountJson<Record<string, unknown> | null>(
      KEYS.profile,
      null,
    ),
  };
}

/**
 * Gère l'isolation par compte et la synchronisation automatique avec PostgreSQL (/api/sync).
 * - Sans compte connecté : aucune sauvegarde persistante (mode invité en mémoire uniquement).
 * - Avec compte connecté : espace isolé par userId + synchro cloud PC <-> iPhone.
 */
export function CloudSyncManager() {
  const { data: session, isPending } = useSession();
  const userId = session?.user?.id ?? null;
  const hydratedForUserRef = useRef<string | null>(null);
  const applyingCloudRef = useRef(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (isPending) return;

    // Bascule immédiatement l'espace de stockage sur le compte actif (ou mode invité éphémère)
    setActiveStorageUser(userId);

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
          body: JSON.stringify(collectAccountPayload()),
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

        // Vérifie si l'utilisateur vient de terminer le test morphologique avant de créer son compte
        let pendingOnboarding: {
          input: OnboardingProfileInput;
          plan: ComputedNutritionPlan;
        } | null = null;
        try {
          const rawPending = window.sessionStorage.getItem(
            PENDING_ONBOARDING_KEY,
          );
          if (rawPending) {
            pendingOnboarding = JSON.parse(rawPending) as {
              input: OnboardingProfileInput;
              plan: ComputedNutritionPlan;
            };
            window.sessionStorage.removeItem(PENDING_ONBOARDING_KEY);
          }
        } catch {
          pendingOnboarding = null;
        }

        if (pendingOnboarding) {
          applyingCloudRef.current = true;
          try {
            const savedProfile = {
              completed: true,
              completedAt: new Date().toISOString(),
              input: pendingOnboarding.input,
              plan: pendingOnboarding.plan,
            };
            writeAccountJson(KEYS.profile, savedProfile);

            const existingDiary = readAccountJson<{
              entries?: unknown[];
              waterByDate?: Record<string, number>;
              customFoods?: unknown[];
              goals?: Record<string, unknown>;
            } | null>(KEYS.diary, null);

            writeAccountJson(KEYS.diary, {
              entries: existingDiary?.entries ?? [],
              waterByDate: existingDiary?.waterByDate ?? {},
              customFoods: existingDiary?.customFoods ?? [],
              goals: {
                ...DEFAULT_DIET_GOALS,
                ...(existingDiary?.goals ?? {}),
                ...pendingOnboarding.plan.goals,
              },
            });

            broadcastAccountStorageRefresh();
          } finally {
            applyingCloudRef.current = false;
          }
          await pushToCloud();
          return;
        }

        if (data.state) {
          applyingCloudRef.current = true;
          try {
            if (data.state.diary) {
              writeAccountJson(KEYS.diary, data.state.diary);
            }
            if (Array.isArray(data.state.weeklyPlan)) {
              writeAccountJson(KEYS.weeklyPlan, data.state.weeklyPlan);
            }
            if (Array.isArray(data.state.recipes)) {
              writeAccountJson(KEYS.recipes, data.state.recipes);
            }
            if (Array.isArray(data.state.favoriteRecipeIds)) {
              writeAccountJson(KEYS.favorites, data.state.favoriteRecipeIds);
            }
            if (Array.isArray(data.state.weightLog)) {
              writeAccountJson(KEYS.weightLog, data.state.weightLog);
            }
            if (data.state.onboardingProfile) {
              writeAccountJson(KEYS.profile, data.state.onboardingProfile);
            }
            broadcastAccountStorageRefresh();
          } finally {
            setTimeout(() => {
              applyingCloudRef.current = false;
            }, 100);
          }
        } else {
          // Nouveau compte : initialise son état vide en cloud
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
  }, [userId, isPending]);

  return null;
}
