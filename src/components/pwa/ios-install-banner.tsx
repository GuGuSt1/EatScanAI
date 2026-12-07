"use client";

import { useEffect, useState } from "react";
import { Share, Smartphone, X } from "lucide-react";

const DISMISS_KEY = "eatscanai.ios-install-dismissed.v1";

/**
 * Bandeau discret affiché uniquement sur iPhone/iPad dans Safari (hors mode installé)
 * pour guider l'ajout sur l'écran d'accueil en 2 taps.
 */
export function IosInstallBanner() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const check = () => {
      try {
        if (window.localStorage.getItem(DISMISS_KEY) === "1") return;
      } catch {
        // Ignore
      }
      const ua = navigator.userAgent;
      const isIos = /iPhone|iPad|iPod/i.test(ua);
      const isStandalone =
        window.matchMedia("(display-mode: standalone)").matches ||
        Boolean((navigator as unknown as { standalone?: boolean }).standalone);

      if (isIos && !isStandalone) {
        setVisible(true);
      }
    };
    check();
  }, []);

  if (!visible) return null;

  function dismiss() {
    setVisible(false);
    try {
      window.localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // Ignore
    }
  }

  return (
    <div className="fixed inset-x-3 bottom-20 z-40 rounded-2xl border border-primary/30 bg-card/95 p-3.5 shadow-xl backdrop-blur-md md:hidden">
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
          <Smartphone className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1 text-xs">
          <p className="font-bold text-foreground">
            Installer EatScanAI sur ton iPhone
          </p>
          <p className="mt-0.5 text-muted-foreground">
            Appuie sur{" "}
            <span className="inline-flex items-center gap-0.5 font-semibold text-foreground">
              Partager <Share className="inline h-3 w-3" />
            </span>{" "}
            en bas de Safari puis sur{" "}
            <strong className="text-foreground">
              « Sur l&apos;écran d&apos;accueil »
            </strong>
            .
          </p>
        </div>
        <button
          type="button"
          onClick={dismiss}
          className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
          aria-label="Fermer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
