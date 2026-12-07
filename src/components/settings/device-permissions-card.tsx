"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Bell,
  Camera,
  CheckCircle2,
  Loader2,
  Mic,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useNotifications } from "@/modules/notifications";
import { cn } from "@/lib/utils";

type PermState = "granted" | "prompt" | "denied" | "unsupported";

function statusBadge(state: PermState) {
  if (state === "granted") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
        <CheckCircle2 className="h-3 w-3" />
        Autorisé
      </span>
    );
  }
  if (state === "denied") {
    return (
      <span className="rounded-full bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700 dark:text-rose-400">
        Bloqué (réglages)
      </span>
    );
  }
  if (state === "unsupported") {
    return (
      <span className="rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
        Indisponible
      </span>
    );
  }
  return (
    <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
      À autoriser
    </span>
  );
}

export function DevicePermissionsCard() {
  const { requestBrowserPermission } = useNotifications();
  const [notifState, setNotifState] = useState<PermState>("prompt");
  const [micState, setMicState] = useState<PermState>("prompt");
  const [camState, setCamState] = useState<PermState>("prompt");
  const [busy, setBusy] = useState<string | null>(null);

  const refreshStatuses = useCallback(async () => {
    if (typeof window === "undefined") return;

    if (!("Notification" in window)) {
      setNotifState("unsupported");
    } else if (Notification.permission === "granted") {
      setNotifState("granted");
    } else if (Notification.permission === "denied") {
      setNotifState("denied");
    } else {
      setNotifState("prompt");
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setMicState("unsupported");
      setCamState("unsupported");
      return;
    }

    if ("permissions" in navigator && navigator.permissions?.query) {
      for (const [name, setter] of [
        ["microphone", setMicState],
        ["camera", setCamState],
      ] as const) {
        try {
          const res = await navigator.permissions.query({
            name: name as PermissionName,
          });
          setter(res.state as PermState);
        } catch {
          // Safari ne supporte pas permissions.query pour camera/microphone : reste sur "prompt"
        }
      }
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function loadInitial() {
      await Promise.resolve();
      if (!cancelled) {
        await refreshStatuses();
      }
    }
    void loadInitial();
    return () => {
      cancelled = true;
    };
  }, [refreshStatuses]);

  async function requestNotifications() {
    setBusy("notif");
    try {
      await requestBrowserPermission();
      await refreshStatuses();
    } finally {
      setBusy(null);
    }
  }

  async function requestMedia(kind: "mic" | "cam") {
    setBusy(kind);
    try {
      const stream = await navigator.mediaDevices.getUserMedia(
        kind === "mic" ? { audio: true } : { video: { facingMode: "environment" } },
      );
      // Libère immédiatement le matériel une fois l'autorisation mémorisée
      stream.getTracks().forEach((t) => t.stop());
      if (kind === "mic") setMicState("granted");
      else setCamState("granted");
    } catch {
      if (kind === "mic") setMicState("denied");
      else setCamState("denied");
    } finally {
      setBusy(null);
    }
  }

  async function requestAll() {
    setBusy("all");
    try {
      if (notifState !== "granted" && notifState !== "unsupported") {
        await requestBrowserPermission();
      }
      if (navigator.mediaDevices?.getUserMedia) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: true,
            video: { facingMode: "environment" },
          });
          stream.getTracks().forEach((t) => t.stop());
          setMicState("granted");
          setCamState("granted");
        } catch {
          // Si refus groupé, on tente séparément
          await requestMedia("mic");
          await requestMedia("cam");
        }
      }
      await refreshStatuses();
    } finally {
      setBusy(null);
    }
  }

  const allGranted =
    notifState === "granted" &&
    micState === "granted" &&
    camState === "granted";

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-primary" />
            <CardTitle>Autorisations (Notifications, Micro &amp; Caméra)</CardTitle>
          </div>
          <CardDescription>
            Autorise une seule fois tes accès pour que les rappels, la dictée
            vocale Siri et le scanner fonctionnent sans interruption.
          </CardDescription>
        </div>

        <button
          type="button"
          disabled={allGranted || busy !== null}
          onClick={() => void requestAll()}
          className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground shadow-xs hover:opacity-90 disabled:opacity-50"
        >
          {busy === "all" ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <ShieldCheck className="h-3.5 w-3.5" />
          )}
          {allGranted ? "Tout est autorisé" : "Tout autoriser"}
        </button>
      </CardHeader>

      <CardContent className="space-y-3">
        <div className="grid gap-2.5 sm:grid-cols-3">
          {/* Notifications */}
          <div className="flex flex-col justify-between gap-2.5 rounded-xl border border-border bg-background p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                <Bell className="h-4 w-4 text-primary" />
                Notifications
              </span>
              {statusBadge(notifState)}
            </div>
            <p className="text-[11px] text-muted-foreground">
              Rappels hydratation, repas et planification.
            </p>
            <button
              type="button"
              disabled={
                notifState === "granted" ||
                notifState === "unsupported" ||
                busy !== null
              }
              onClick={() => void requestNotifications()}
              className={cn(
                "w-full rounded-lg border border-border py-1.5 text-xs font-semibold transition-colors",
                notifState === "granted"
                  ? "bg-muted text-muted-foreground"
                  : "bg-card text-foreground hover:bg-muted",
              )}
            >
              {busy === "notif"
                ? "Demande..."
                : notifState === "granted"
                  ? "Actif"
                  : "Autoriser"}
            </button>
          </div>

          {/* Micro */}
          <div className="flex flex-col justify-between gap-2.5 rounded-xl border border-border bg-background p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                <Mic className="h-4 w-4 text-emerald-500" />
                Microphone
              </span>
              {statusBadge(micState)}
            </div>
            <p className="text-[11px] text-muted-foreground">
              Dictée vocale rapide façon Siri sur téléphone.
            </p>
            <button
              type="button"
              disabled={
                micState === "granted" ||
                micState === "unsupported" ||
                busy !== null
              }
              onClick={() => void requestMedia("mic")}
              className={cn(
                "w-full rounded-lg border border-border py-1.5 text-xs font-semibold transition-colors",
                micState === "granted"
                  ? "bg-muted text-muted-foreground"
                  : "bg-card text-foreground hover:bg-muted",
              )}
            >
              {busy === "mic"
                ? "Demande..."
                : micState === "granted"
                  ? "Actif"
                  : "Autoriser"}
            </button>
          </div>

          {/* Caméra */}
          <div className="flex flex-col justify-between gap-2.5 rounded-xl border border-border bg-background p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                <Camera className="h-4 w-4 text-sky-500" />
                Caméra
              </span>
              {statusBadge(camState)}
            </div>
            <p className="text-[11px] text-muted-foreground">
              Scan photo d&apos;assiette IA, QR code et code-barres.
            </p>
            <button
              type="button"
              disabled={
                camState === "granted" ||
                camState === "unsupported" ||
                busy !== null
              }
              onClick={() => void requestMedia("cam")}
              className={cn(
                "w-full rounded-lg border border-border py-1.5 text-xs font-semibold transition-colors",
                camState === "granted"
                  ? "bg-muted text-muted-foreground"
                  : "bg-card text-foreground hover:bg-muted",
              )}
            >
              {busy === "cam"
                ? "Demande..."
                : camState === "granted"
                  ? "Actif"
                  : "Autoriser"}
            </button>
          </div>
        </div>

        <div className="flex items-start gap-2 rounded-xl bg-muted/50 px-3.5 py-2.5 text-[11px] text-muted-foreground">
          <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
          <p>
            <strong>Astuce iPhone :</strong> ajoute EatScanAI à l&apos;écran
            d&apos;accueil (<em>Partager → Sur l&apos;écran d&apos;accueil</em>)
            et règle <em>Réglages → Safari → Caméra &amp; Micro → Autoriser</em>{" "}
            pour ne plus jamais avoir de demande répétée.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
