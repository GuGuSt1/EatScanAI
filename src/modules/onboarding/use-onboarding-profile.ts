"use client";

import { useCallback, useEffect, useState } from "react";
import { readAccountItem, writeAccountItem } from "@/lib/account-storage";
import type {
  ComputedNutritionPlan,
  OnboardingProfileInput,
  SavedUserProfile,
} from "./types";

const PROFILE_STORAGE_KEY = "eatscanai.profile.v1";
const DISMISSED_KEY = "eatscanai.onboarding-dismissed.v1";

function readProfile(): SavedUserProfile | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = readAccountItem(PROFILE_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as SavedUserProfile;
  } catch {
    return null;
  }
}

export function useOnboardingProfile() {
  const [profile, setProfile] = useState<SavedUserProfile | null>(null);
  const [dismissed, setDismissed] = useState(true);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const sync = () => {
      setProfile(readProfile());
      try {
        setDismissed(window.sessionStorage.getItem(DISMISSED_KEY) === "1");
      } catch {
        setDismissed(false);
      }
      setHydrated(true);
    };
    sync();

    window.addEventListener("storage", sync);
    window.addEventListener("eatscanai-profile-updated", sync);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener("eatscanai-profile-updated", sync);
    };
  }, []);

  const saveProfile = useCallback(
    (input: OnboardingProfileInput, plan: ComputedNutritionPlan) => {
      const saved: SavedUserProfile = {
        completed: true,
        completedAt: new Date().toISOString(),
        input,
        plan,
      };
      setProfile(saved);
      if (typeof window !== "undefined") {
        try {
          writeAccountItem(PROFILE_STORAGE_KEY, JSON.stringify(saved));
          window.dispatchEvent(new Event("eatscanai-profile-updated"));
        } catch {
          // Ignore quota errors
        }
      }
    },
    [],
  );

  const dismissForSession = useCallback(() => {
    setDismissed(true);
    if (typeof window !== "undefined") {
      try {
        window.sessionStorage.setItem(DISMISSED_KEY, "1");
      } catch {
        // Ignore
      }
    }
  }, []);

  const needsOnboarding = hydrated && !profile?.completed && !dismissed;

  return {
    hydrated,
    profile,
    needsOnboarding,
    saveProfile,
    dismissForSession,
  };
}
