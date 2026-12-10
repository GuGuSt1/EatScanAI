import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import { CloudSyncManager } from "@/components/auth/cloud-sync-manager";
import { AppShell } from "@/components/layout/app-shell";
import { IosInstallBanner } from "@/components/pwa/ios-install-banner";
import { SwRegister } from "@/components/pwa/sw-register";
import "./globals.css";

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-jakarta",
  display: "swap",
});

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
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/favicon.ico", sizes: "32x32" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    shortcut: "/favicon.ico",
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
    { media: "(prefers-color-scheme: light)", color: "#f6f7f4" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0f13" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="fr"
      className={`${plusJakartaSans.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-background text-foreground">
        <SwRegister />
        <CloudSyncManager />
        <AppShell>{children}</AppShell>
        <IosInstallBanner />
      </body>
    </html>
  );
}
