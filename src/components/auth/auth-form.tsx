"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Cloud,
  Loader2,
  Lock,
  Mail,
  User,
} from "lucide-react";
import { EatScanMark } from "@/components/branding/eatscan-logo";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { OnboardingWizard } from "@/components/onboarding/onboarding-wizard";
import { signIn, signUp, useSession } from "@/lib/auth-client";
import type {
  ComputedNutritionPlan,
  OnboardingProfileInput,
} from "@/modules/onboarding";
import { cn } from "@/lib/utils";

export const PENDING_ONBOARDING_KEY = "eatscanai.pending-onboarding.v1";

interface AuthFormProps {
  googleEnabled: boolean;
  initialError?: string;
}

function mapOAuthError(code?: string): string | null {
  if (!code) return null;
  if (code === "access_denied") {
    return "Connexion Google annulée.";
  }
  if (code === "state_mismatch") {
    return "La session Google a expiré ou vient d'un autre domaine. Réessaie.";
  }
  return "Impossible de finaliser la connexion Google. Vérifie les URI de redirection autorisés dans Google Cloud Console.";
}

type AuthViewMode = "login" | "signup-test" | "signup-credentials";

export function AuthForm({ googleEnabled, initialError }: AuthFormProps) {
  const router = useRouter();
  const { data: session } = useSession();

  const [mode, setMode] = useState<AuthViewMode>("login");
  const [pendingResult, setPendingResult] = useState<{
    input: OnboardingProfileInput;
    plan: ComputedNutritionPlan;
  } | null>(null);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(() =>
    mapOAuthError(initialError),
  );

  // Si l'utilisateur est déjà connecté, renvoie directement vers le Journal
  useEffect(() => {
    if (session?.user?.id) {
      router.replace("/");
    }
  }, [session?.user?.id, router]);

  function handleOnboardingCompleted(
    input: OnboardingProfileInput,
    plan: ComputedNutritionPlan,
  ) {
    setPendingResult({ input, plan });
    if (input.firstName?.trim() && !name.trim()) {
      setName(input.firstName.trim());
    }
    try {
      window.sessionStorage.setItem(
        PENDING_ONBOARDING_KEY,
        JSON.stringify({ input, plan }),
      );
    } catch {
      // Ignore storage errors
    }
    setMode("signup-credentials");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function handleEmailSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      if (mode === "signup-credentials") {
        if (pendingResult) {
          try {
            window.sessionStorage.setItem(
              PENDING_ONBOARDING_KEY,
              JSON.stringify(pendingResult),
            );
          } catch {
            // Ignore
          }
        }
        const res = await signUp.email({
          email: email.trim(),
          password,
          name: name.trim() || email.split("@")[0] || "Utilisateur",
        });
        if (res.error) {
          setError(
            res.error.message ?? "Impossible de créer le compte pour le moment.",
          );
          return;
        }
        router.replace("/");
        router.refresh();
      } else {
        const trimmed = email.trim();
        const resolvedEmail = trimmed.includes("@")
          ? trimmed
          : `${trimmed.toLowerCase()}@eatscan.ai`;
        const res = await signIn.email({
          email: resolvedEmail,
          password,
        });
        if (res.error) {
          setError(res.error.message ?? "Email ou mot de passe incorrect.");
          return;
        }
        router.replace("/");
        router.refresh();
      }
    } catch {
      setError("Erreur réseau. Vérifie ta connexion et la base PostgreSQL.");
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleSignIn() {
    setError(null);
    setGoogleLoading(true);
    try {
      if (pendingResult) {
        try {
          window.sessionStorage.setItem(
            PENDING_ONBOARDING_KEY,
            JSON.stringify(pendingResult),
          );
        } catch {
          // Ignore
        }
      }
      const res = await signIn.social({
        provider: "google",
        callbackURL: "/",
        errorCallbackURL: "/login?error=google_oauth_failed",
      });
      if (res?.error) {
        setError(
          res.error.message ?? "Impossible de démarrer la connexion Google.",
        );
        setGoogleLoading(false);
      }
    } catch {
      setError("Erreur lors de la connexion Google.");
      setGoogleLoading(false);
    }
  }

  // ÉTAPE 1 DE L'INSCRIPTION : Test morphologique & objectifs (obligatoire, sans bouton Passer)
  if (mode === "signup-test") {
    return (
      <div className="mx-auto max-w-3xl space-y-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setMode("login")}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Déjà un compte ? Se connecter
          </button>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
            Inscription • 1/2 : Ton bilan personnalisé
          </span>
        </div>

        <OnboardingWizard
          finishLabel="Continuer vers mes identifiants"
          onCompleteWithResult={handleOnboardingCompleted}
        />
      </div>
    );
  }

  const isSignupCreds = mode === "signup-credentials";

  return (
    <div className="mx-auto max-w-md space-y-6 py-6">
      <div className="text-center">
        <EatScanMark className="mx-auto h-14 w-14 rounded-2xl shadow-md" />
        <h1 className="mt-4 text-2xl font-extrabold tracking-tight">
          {isSignupCreds ? (
            "Finalise ton compte EatScanAI"
          ) : (
            <>
              Bienvenue sur EatScan
              <span className="bg-gradient-to-r from-emerald-600 to-teal-500 bg-clip-text text-transparent dark:from-emerald-400 dark:to-teal-300">
                AI
              </span>
            </>
          )}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {isSignupCreds
            ? "Crée tes identifiants pour sauvegarder ton programme sur-mesure et synchroniser PC & iPhone."
            : "Connecte-toi pour retrouver ton suivi, ou inscris-toi en commençant par ton bilan personnalisé."}
        </p>
      </div>

      {/* Récapitulatif du test juste complété */}
      {isSignupCreds && pendingResult && (
        <div className="space-y-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-bold text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              Bilan terminé • Étape 2/2 : Identifiants
            </span>
            <button
              type="button"
              onClick={() => setMode("signup-test")}
              className="text-[11px] font-medium text-emerald-700 underline hover:opacity-80 dark:text-emerald-400"
            >
              Modifier
            </button>
          </div>
          <p className="font-semibold text-foreground tabular-nums">
            Objectif calibré : {pendingResult.plan.goals.targetCalories} kcal/j
            • P {pendingResult.plan.goals.targetProteinG}g • G{" "}
            {pendingResult.plan.goals.targetCarbsG}g • L{" "}
            {pendingResult.plan.goals.targetFatG}g
          </p>
        </div>
      )}

      <Card>
        <CardHeader className="pb-3">
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError(null);
              }}
              className={cn(
                "rounded-lg py-1.5 text-xs font-semibold transition-colors",
                mode === "login"
                  ? "bg-card text-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Se connecter
            </button>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setMode(pendingResult ? "signup-credentials" : "signup-test");
              }}
              className={cn(
                "rounded-lg py-1.5 text-xs font-semibold transition-colors",
                isSignupCreds
                  ? "bg-card text-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              S&apos;inscrire
            </button>
          </div>
          <CardTitle className="sr-only">Authentification</CardTitle>
          <CardDescription className="pt-2 text-center text-xs">
            <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
              <Cloud className="h-3.5 w-3.5" />
              Sauvegarde cloud sécurisée sur PostgreSQL
            </span>
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          {/* Bouton Google */}
          <button
            type="button"
            disabled={!googleEnabled || googleLoading}
            onClick={handleGoogleSignIn}
            className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-border bg-background px-4 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-55"
          >
            {googleLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                />
              </svg>
            )}
            {isSignupCreds
              ? "Créer mon compte avec Google"
              : "Continuer avec Google"}
          </button>

          <div className="relative flex items-center py-1">
            <div className="flex-1 border-t border-border" />
            <span className="px-3 text-[11px] uppercase text-muted-foreground">
              ou par email
            </span>
            <div className="flex-1 border-t border-border" />
          </div>

          <form onSubmit={handleEmailSubmit} className="space-y-3">
            {isSignupCreds && (
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Prénom / Pseudo
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Augustin"
                    className="w-full rounded-xl border border-border bg-background py-2.5 pl-9 pr-3 text-sm outline-none focus:border-primary"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                {isSignupCreds ? "Adresse email" : "Email ou identifiant"}
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  type={isSignupCreds ? "email" : "text"}
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={
                    isSignupCreds ? "toi@exemple.fr" : "toi@exemple.fr ou admin"
                  }
                  className="w-full rounded-xl border border-border bg-background py-2.5 pl-9 pr-3 text-sm outline-none focus:border-primary"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                Mot de passe (8 caractères min.)
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-border bg-background py-2.5 pl-9 pr-3 text-sm outline-none focus:border-primary"
                />
              </div>
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-400">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-xs hover:opacity-90 disabled:opacity-50"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {isSignupCreds ? "Créer mon compte" : "Se connecter"}
            </button>
          </form>

          {!isSignupCreds && (
            <div className="border-t border-border pt-3 text-center text-xs text-muted-foreground">
              Pas encore de compte ?{" "}
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setMode("signup-test");
                }}
                className="font-semibold text-primary hover:underline"
              >
                Faire le bilan &amp; m&apos;inscrire
              </button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
