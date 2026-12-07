import type { Metadata, Viewport } from "next";
import { CloudSyncManager } from "@/components/auth/cloud-sync-manager";
import { AppShell } from "@/components/layout/app-shell";
import { IosInstallBanner } from "@/components/pwa/ios-install-banner";
import { SwRegister } from "@/components/pwa/sw-register";
import { isDatabaseConfigured } from "@/lib/env";
import "./globals.css";

export const metadata: Metadata = {
  title: "EatScanAI — Suivi nutritionnel haute précision",
  description:
    "Suivez vos calories, macronutriments, micronutriments et hydratation avec analyse photo IA, scan code-barres, Ciqual et recettes maison.",
  applicationName: "EatScanAI",
  appleWebApp: {
    capable: true,
    title: "EatScanAI",
    statusBarStyle: "default",
  },
  formatDetection: {
    telephone: false,
  },
  icons: {
    icon: "/icons/icon-192.png",
    apple: "/icons/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f8fafc" },
    { media: "(prefers-color-scheme: dark)", color: "#090d14" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const dbReady = isDatabaseConfigured();

  return (
    <html lang="fr" className="h-full antialiased">
      <body className="min-h-full bg-background text-foreground">
        <SwRegister />
        <CloudSyncManager />
        <AppShell dbReady={dbReady}>{children}</AppShell>
        <IosInstallBanner />
      </body>
    </html>
  );
}
