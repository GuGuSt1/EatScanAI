"use client";

import { usePathname } from "next/navigation";
import { useSession } from "@/lib/auth-client";
import { useOnboardingProfile } from "@/modules/onboarding/use-onboarding-profile";
import { OnboardingWizard } from "./onboarding-wizard";

/**
 * Déclenche automatiquement le questionnaire morphologique & objectifs
 * dès la première connexion d'un compte, sans bloquer l'utilisateur
 * (bouton "Passer" disponible).
 */
export function OnboardingGate() {
  const pathname = usePathname();
  const { data: session } = useSession();
  const { needsOnboarding } = useOnboardingProfile();

  if (
    !session?.user?.id ||
    !needsOnboarding ||
    pathname === "/onboarding" ||
    pathname === "/login"
  ) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-background/95 p-4 backdrop-blur-md sm:p-8">
      <div className="py-4">
        <OnboardingWizard />
      </div>
    </div>
  );
}
