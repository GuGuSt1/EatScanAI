"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  BookOpen,
  CalendarCheck2,
  ChefHat,
  Cloud,
  Loader2,
  LogIn,
  LogOut,
  ScanLine,
  Search,
  Settings,
  Sparkles,
} from "lucide-react";
import { OnboardingGate } from "@/components/onboarding/onboarding-gate";
import { NotificationCenter } from "@/components/notifications/notification-center";
import { ProgramCoachChat } from "@/components/ai/program-coach-chat";
import { signOut, useSession } from "@/lib/auth-client";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { href: "/", label: "Journal", icon: BookOpen },
  { href: "/plan", label: "Plan semaine", icon: CalendarCheck2 },
  { href: "/foods", label: "Aliments", icon: Search },
  { href: "/scan", label: "Scanner", icon: ScanLine },
  { href: "/recipes", label: "Recettes", icon: ChefHat },
  { href: "/stats", label: "Stats", icon: BarChart3 },
  { href: "/settings", label: "Objectifs", icon: Settings },
] as const;

interface AppShellProps {
  children: React.ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { data: session, isPending } = useSession();
  const user = session?.user ?? null;

  // Redirige tout visiteur non connecté vers la page Connexion / Inscription (/login)
  useEffect(() => {
    if (!isPending && !user && pathname !== "/login") {
      router.replace("/login");
    }
  }, [isPending, user, pathname, router]);

  // Page Connexion / Inscription pleine largeur (sans sidebar ni barre mobile)
  if (pathname === "/login") {
    return (
      <div className="min-h-screen bg-background px-4 py-6 sm:px-6">
        {children}
      </div>
    );
  }

  // Pendant la vérification de session ou la redirection vers /login
  if (isPending || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3 text-muted-foreground">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-sm">
            <Sparkles className="h-5 w-5" />
          </div>
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <OnboardingGate />
      {/* Sidebar Desktop (fixe pendant le scroll) */}
      <aside className="hidden w-64 shrink-0 border-r border-border bg-card md:sticky md:top-0 md:flex md:h-screen md:flex-col md:overflow-y-auto">
        <div className="flex h-16 items-center justify-between gap-2 border-b border-border px-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-xs">
              <Sparkles className="h-5 w-5" />
            </div>
            <div className="flex flex-col">
              <span className="text-base font-bold tracking-tight">
                EatScanAI
              </span>
              <span className="text-[11px] text-muted-foreground">
                Nutrition haute précision
              </span>
            </div>
          </div>
          <NotificationCenter />
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
            const active =
              href === "/" ? pathname === "/" : pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                className={cn(
                  "flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors",
                  active
                    ? "bg-primary/10 text-primary"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-border p-4">
          {user ? (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs">
              <div className="min-w-0">
                <p className="flex items-center gap-1 truncate font-semibold text-foreground">
                  <Cloud className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  {user.name || user.email}
                </p>
                <p className="truncate text-[11px] text-emerald-700 dark:text-emerald-400">
                  Synchro cloud active
                </p>
              </div>
              <button
                type="button"
                onClick={() => void signOut()}
                title="Se déconnecter"
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-background hover:text-foreground"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <Link
              href="/login"
              className="flex items-center justify-center gap-1.5 rounded-xl bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground shadow-xs hover:opacity-90"
            >
              <LogIn className="h-3.5 w-3.5" />
              Connexion / Créer compte
            </Link>
          )}
        </div>
      </aside>

      {/* En-tête Mobile (compatible encoche / Dynamic Island iPhone) */}
      <header className="safe-top sticky top-0 z-20 border-b border-border bg-card/90 backdrop-blur-md md:hidden">
        <div className="flex h-14 items-center justify-between px-4">
          <Link href="/" className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Sparkles className="h-4 w-4" />
            </div>
            <span className="font-bold tracking-tight">EatScanAI</span>
          </Link>
          <div className="flex items-center gap-2">
            <NotificationCenter />
            {user ? (
              <button
                type="button"
                onClick={() => void signOut()}
                className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400"
              >
                <Cloud className="h-3 w-3" />
                {user.name?.split(" ")[0] || "Compte"}
              </button>
            ) : (
              <Link
                href="/login"
                className="inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1 text-[11px] font-semibold text-primary-foreground"
              >
                <LogIn className="h-3 w-3" />
                Connexion
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Contenu principal */}
      <main className="flex-1 pb-24 md:pb-8">
        <div className="mx-auto w-full max-w-6xl px-4 py-6 md:px-8 md:py-8">
          {children}
        </div>
      </main>

      {/* Barre inférieure Mobile (compatible barre Home iPhone) */}
      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-20 border-t border-border bg-card/95 backdrop-blur-md md:hidden">
        <div className="flex h-16 items-center justify-around px-2">
          {NAV_ITEMS.slice(0, 5).map(({ href, label, icon: Icon }) => {
            const active =
              href === "/" ? pathname === "/" : pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                className={cn(
                  "flex flex-col items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors",
                  active ? "text-primary" : "text-muted-foreground",
                )}
              >
                <Icon className="h-5 w-5" />
                <span>{label}</span>
              </Link>
            );
          })}
        </div>
      </nav>

      {/* Coach IA flottant pour discuter et modifier le programme en direct */}
      <ProgramCoachChat />
    </div>
  );
}
