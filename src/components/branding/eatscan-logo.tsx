import { useId } from "react";
import { cn } from "@/lib/utils";

interface EatScanMarkProps {
  className?: string;
}

/**
 * Emblème vectoriel EatScanAI : viseur de scan géométrique encadrant une assiette
 * minimaliste et son anneau de 3 macros (protéines, glucides, lipides).
 */
export function EatScanMark({ className }: EatScanMarkProps) {
  const uid = useId().replace(/:/g, "");
  const bgId = `eatscan-bg-${uid}`;
  const glowId = `eatscan-glow-${uid}`;
  const beamId = `eatscan-beam-${uid}`;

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
          <stop offset="0%" stopColor="#065F46" />
          <stop offset="55%" stopColor="#042F2E" />
          <stop offset="100%" stopColor="#0F172A" />
        </linearGradient>
        <radialGradient id={glowId} cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(22 18) rotate(52) scale(38)">
          <stop offset="0%" stopColor="#10B981" stopOpacity="0.34" />
          <stop offset="100%" stopColor="#10B981" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={beamId} x1="15" y1="32" x2="49" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#A7F3D0" stopOpacity="0" />
          <stop offset="50%" stopColor="#ECFDF5" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#A7F3D0" stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* Squircle de fond sombre émeraude */}
      <rect width="64" height="64" rx="16" fill={`url(#${bgId})`} />
      <rect width="64" height="64" rx="16" fill={`url(#${glowId})`} />
      <rect
        x="0.75"
        y="0.75"
        width="62.5"
        height="62.5"
        rx="15.25"
        stroke="#FFFFFF"
        strokeOpacity="0.14"
        strokeWidth="1.5"
      />

      {/* Coins du viseur de scan */}
      <path
        d="M13 22V17C13 14.7909 14.7909 13 17 13H22M42 13H47C49.2091 13 51 14.7909 51 17V22M51 42V47C51 49.2091 49.2091 51 47 51H42M22 51H17C14.7909 51 13 49.2091 13 47V42"
        stroke="#FFFFFF"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeOpacity="0.9"
      />

      {/* Assiette intérieure subtile */}
      <circle
        cx="32"
        cy="32"
        r="6.2"
        fill="#FFFFFF"
        fillOpacity="0.08"
        stroke="#FFFFFF"
        strokeOpacity="0.22"
        strokeWidth="1.1"
      />

      {/* Anneau 3 macros : Protéines (émeraude), Glucides (cyan), Lipides (ambre) */}
      <circle
        cx="32"
        cy="32"
        r="11.5"
        stroke="#34D399"
        strokeWidth="3.6"
        strokeLinecap="round"
        strokeDasharray="27.3 72.26"
        transform="rotate(-130 32 32)"
      />
      <circle
        cx="32"
        cy="32"
        r="11.5"
        stroke="#38BDF8"
        strokeWidth="3.6"
        strokeLinecap="round"
        strokeDasharray="17.26 72.26"
        transform="rotate(34 32 32)"
      />
      <circle
        cx="32"
        cy="32"
        r="11.5"
        stroke="#FBBF24"
        strokeWidth="3.6"
        strokeLinecap="round"
        strokeDasharray="10.84 72.26"
        transform="rotate(148 32 32)"
      />

      {/* Faisceau de scan horizontal lumineux */}
      <line
        x1="15"
        y1="32"
        x2="49"
        y2="32"
        stroke={`url(#${beamId})`}
        strokeWidth="1.8"
        strokeLinecap="round"
      />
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
