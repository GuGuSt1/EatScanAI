import { useId } from "react";
import { cn } from "@/lib/utils";

interface EatScanMarkProps {
  className?: string;
}

/**
 * Emblème vectoriel EatScanAI : viseur de scan minimaliste encadrant une feuille/assiette
 * lumineuse sur fond dégradé émeraude-sauge.
 */
export function EatScanMark({ className }: EatScanMarkProps) {
  const uid = useId().replace(/:/g, "");
  const bgId = `eatscan-bg-${uid}`;
  const shineId = `eatscan-shine-${uid}`;
  const leafId = `eatscan-leaf-${uid}`;

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={cn("h-9 w-9 shrink-0 rounded-xl shadow-xs", className)}
    >
      <defs>
        <linearGradient id={bgId} x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#10B981" />
          <stop offset="55%" stopColor="#059669" />
          <stop offset="100%" stopColor="#047857" />
        </linearGradient>
        <linearGradient id={shineId} x1="12" y1="8" x2="48" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={leafId} x1="22" y1="18" x2="44" y2="45" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#D1FAE5" />
        </linearGradient>
      </defs>

      {/* Squircle de fond */}
      <rect width="64" height="64" rx="16" fill={`url(#${bgId})`} />
      <rect x="0.75" y="0.75" width="62.5" height="62.5" rx="15.25" stroke="#FFFFFF" strokeOpacity="0.18" strokeWidth="1.5" />
      <path d="M16 1.5H48C56 1.5 62.5 8 62.5 16V24C48 19 24 22 1.5 34V16C1.5 8 8 1.5 16 1.5Z" fill={`url(#${shineId})`} />

      {/* Coins du viseur de scan */}
      <path
        d="M14 23V18C14 15.7909 15.7909 14 18 14H23M41 14H46C48.2091 14 50 15.7909 50 18V23M50 41V46C50 48.2091 48.2091 50 46 50H41M23 50H18C15.7909 50 14 48.2091 14 46V41"
        stroke="#FFFFFF"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeOpacity="0.92"
      />

      {/* Feuille nutrition stylisée au centre */}
      <path
        d="M42.5 21.5C32.5 21.5 24 27 22.5 36.2C22.1 38.7 23.8 41.3 26.2 42C35.2 44.3 42.5 36.2 42.5 21.5Z"
        fill={`url(#${leafId})`}
      />
      <path
        d="M21.5 43.5C25.5 38.2 31.2 33.4 37.5 29.8"
        stroke="#047857"
        strokeWidth="2.4"
        strokeLinecap="round"
      />

      {/* Ligne laser de scan subtile + étincelle IA */}
      <line
        x1="16"
        y1="32.5"
        x2="48"
        y2="32.5"
        stroke="#A7F3D0"
        strokeWidth="2"
        strokeLinecap="round"
        strokeOpacity="0.85"
      />
      <circle cx="46.5" cy="18.5" r="2.2" fill="#ECFDF5" />
    </svg>
  );
}

interface EatScanLogoProps {
  compact?: boolean;
  showSubtitle?: boolean;
  className?: string;
}

/**
 * Logo complet EatScanAI (emblème + typographie bicolore).
 */
export function EatScanLogo({
  compact = false,
  showSubtitle = false,
  className,
}: EatScanLogoProps) {
  return (
    <div className={cn("inline-flex items-center gap-2.5", className)}>
      <EatScanMark className={compact ? "h-8 w-8 rounded-lg" : "h-9 w-9 rounded-xl"} />
      <div className="flex flex-col leading-none">
        <span
          className={cn(
            "font-extrabold tracking-tight text-foreground",
            compact ? "text-base" : "text-[17px]",
          )}
        >
          EatScan
          <span className="bg-gradient-to-r from-emerald-600 to-teal-500 bg-clip-text text-transparent dark:from-emerald-400 dark:to-teal-300">
            AI
          </span>
        </span>
        {showSubtitle && (
          <span className="mt-1 text-[11px] font-medium text-muted-foreground">
            Nutrition haute précision
          </span>
        )}
      </div>
    </div>
  );
}
