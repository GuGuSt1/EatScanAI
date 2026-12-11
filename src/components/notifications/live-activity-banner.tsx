"use client";

import Link from "next/link";
import {
  CalendarCheck2,
  Camera,
  CheckCircle2,
  Droplets,
  Plus,
  Settings,
  Utensils,
} from "lucide-react";
import type { MealType } from "@/modules/diary";
import { useNotifications } from "@/modules/notifications";
import { cn } from "@/lib/utils";

interface LiveActivityBannerProps {
  onQuickLogMeal?: (mealType: MealType) => void;
}

export function LiveActivityBanner({
  onQuickLogMeal,
}: LiveActivityBannerProps) {
  const { settings, liveActivity, quickAddWater } = useNotifications();

  if (!settings.liveBannerEnabled || !liveActivity) {
    return null;
  }

  const isUrgent = liveActivity.mode === "urgent";
  const isCompleted = liveActivity.mode === "completed";

  const accentBarColor =
    liveActivity.category === "water"
      ? "bg-cyan-400"
      : liveActivity.category === "meal"
        ? "bg-amber-400"
        : liveActivity.category === "plan"
          ? "bg-violet-400"
          : "bg-emerald-400";

  const badgeDotColor = isUrgent
    ? "bg-amber-400"
    : isCompleted
      ? "bg-emerald-400"
      : "bg-cyan-400";

  function renderCategoryIcon() {
    if (liveActivity?.category === "water") {
      return <Droplets className="h-4 w-4 text-cyan-400" />;
    }
    if (liveActivity?.category === "meal") {
      return <Utensils className="h-4 w-4 text-amber-400" />;
    }
    if (liveActivity?.category === "plan") {
      return <CalendarCheck2 className="h-4 w-4 text-violet-400" />;
    }
    return <CheckCircle2 className="h-4 w-4 text-emerald-400" />;
  }

  function renderActionButton() {
    if (!liveActivity) return null;

    if (liveActivity.quickWaterMl) {
      return (
        <button
          type="button"
          onClick={() => quickAddWater(liveActivity.quickWaterMl!)}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-bold text-zinc-950 shadow-sm transition-transform hover:scale-[1.02] active:scale-[0.98]"
        >
          <Droplets className="h-3.5 w-3.5 text-cyan-600" />
          {liveActivity.actionLabel}
        </button>
      );
    }

    if (liveActivity.mealTypeToLog && onQuickLogMeal) {
      return (
        <button
          type="button"
          onClick={() => onQuickLogMeal(liveActivity.mealTypeToLog!)}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-bold text-zinc-950 shadow-sm transition-transform hover:scale-[1.02] active:scale-[0.98]"
        >
          <Plus className="h-3.5 w-3.5 text-amber-600" />
          {liveActivity.actionLabel}
        </button>
      );
    }

    return (
      <Link
        href={liveActivity.actionHref}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-bold text-zinc-950 shadow-sm transition-transform hover:scale-[1.02] active:scale-[0.98]"
      >
        <Camera className="h-3.5 w-3.5 text-emerald-600" />
        {liveActivity.actionLabel}
      </Link>
    );
  }

  return (
    <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-zinc-950 px-4 py-3.5 text-zinc-50 shadow-lg">
      {/* Ligne supérieure façon Live Activity iOS */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="relative flex h-2 w-2">
            {isUrgent && (
              <span
                className={cn(
                  "absolute inline-flex h-full w-full animate-ping rounded-full opacity-75",
                  badgeDotColor,
                )}
              />
            )}
            <span
              className={cn(
                "relative inline-flex h-2 w-2 rounded-full",
                badgeDotColor,
              )}
            />
          </span>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-zinc-300 uppercase">
            {renderCategoryIcon()}
            EN DIRECT · {liveActivity.badgeLabel}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {liveActivity.targetTimeLabel && (
            <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-zinc-200">
              {liveActivity.targetTimeLabel}
            </span>
          )}
          <Link
            href="/settings#notifications"
            className="rounded-full p-1 text-zinc-400 transition-colors hover:bg-white/10 hover:text-white"
            aria-label="Régler les horaires de rappels"
            title="Régler les horaires de rappels"
          >
            <Settings className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {/* Corps : compte à rebours / état + action rapide */}
      <div className="mt-2 flex items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
            <span className="text-2xl font-extrabold tracking-tight tabular-nums text-white sm:text-[26px]">
              {liveActivity.countdownLabel}
            </span>
            <span className="truncate text-sm font-semibold text-zinc-200">
              {liveActivity.title}
            </span>
          </div>
          <p className="mt-0.5 line-clamp-1 text-xs text-zinc-400">
            {liveActivity.subtitle}
          </p>
        </div>

        {renderActionButton()}
      </div>

      {/* Barre de progression fine */}
      <div className="mt-3 flex items-center gap-3">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
          <div
            className={cn(
              "h-full rounded-full transition-all duration-500",
              accentBarColor,
            )}
            style={{ width: `${Math.max(4, liveActivity.progressPct)}%` }}
          />
        </div>
        <span className="shrink-0 text-[11px] font-medium tabular-nums text-zinc-400">
          {liveActivity.progressCaption}
        </span>
      </div>
    </div>
  );
}
