"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Camera,
  Check,
  CheckCircle2,
  Loader2,
  Plus,
  ScanBarcode,
  Search,
  Smartphone,
  Sparkles,
  VideoOff,
} from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  MEAL_TYPES,
  formatLocalDateIso,
  useDiary,
  type MealType,
} from "@/modules/diary";
import type { FoodItem } from "@/modules/foods";
import { scaleNutrition, sumNutrition } from "@/modules/nutrition";
import { compressImageToBase64 } from "@/modules/scanner/image-utils";
import type {
  DetectedPlateItem,
  PlateScanResponse,
} from "@/modules/scanner/types";
import { cn } from "@/lib/utils";

type ScannerTab = "photo" | "barcode";

interface EditablePlateItem extends DetectedPlateItem {
  selected: boolean;
}

interface Html5QrcodeInstance {
  start: (
    cameraIdOrConfig: string | { facingMode: string },
    config: {
      fps: number;
      qrbox?: { width: number; height: number };
      aspectRatio?: number;
      disableFlip?: boolean;
    },
    onSuccess: (decodedText: string) => void,
    onFailure?: (errorMessage: string) => void,
  ) => Promise<null>;
  stop: () => Promise<void>;
  clear: () => void;
  isScanning: boolean;
}

const QR_READER_ELEMENT_ID = "eatscan-qr-reader";

/**
 * Extrait un code-barres EAN/UPC (8 à 14 chiffres) depuis un scan brut
 * ou un QR code GS1 Digital Link / URL Open Food Facts.
 */
function extractBarcodeFromScan(raw: string): string | null {
  const trimmed = raw.trim();
  if (/^\d{8,14}$/.test(trimmed)) return trimmed;
  // GS1 Digital Link ex: https://example.com/01/03017620422003
  const gs1 = trimmed.match(/\/01\/0?(\d{8,14})\b/);
  if (gs1?.[1]) return gs1[1];
  // URL produit contenant un EAN-13 / EAN-8
  const embedded = trimmed.match(/\b(\d{8,14})\b/);
  if (embedded?.[1]) return embedded[1];
  return null;
}

export function ScannerView() {
  const { todayIso, suggestedMeal, addFoodToMeal } = useDiary();

  const [isMobile, setIsMobile] = useState(false);
  const [activeTab, setActiveTab] = useState<ScannerTab>("photo");
  const [mealTypeOverride, setMealTypeOverride] = useState<MealType | null>(
    null,
  );
  const activeMealType = mealTypeOverride ?? suggestedMeal.mealType;

  // === État Photo IA (mobile uniquement) ===
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [scanningPhoto, setScanningPhoto] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [plateTitle, setPlateTitle] = useState<string>("");
  const [plateNotes, setPlateNotes] = useState<string>("");
  const [detectedItems, setDetectedItems] = useState<EditablePlateItem[]>([]);

  // === État Code-Barres & QR Code ===
  const [barcodeInput, setBarcodeInput] = useState("");
  const [loadingBarcode, setLoadingBarcode] = useState(false);
  const [barcodeError, setBarcodeError] = useState<string | null>(null);
  const [scannedProduct, setScannedProduct] = useState<FoodItem | null>(null);
  const [scannedQrText, setScannedQrText] = useState<string | null>(null);
  const [productGrams, setProductGrams] = useState("100");
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const html5QrRef = useRef<Html5QrcodeInstance | null>(null);
  const handlingScanRef = useRef(false);

  const [toast, setToast] = useState<string | null>(null);

  function notify(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 2800);
  }

  // Détection Mobile vs PC côté client
  useEffect(() => {
    const checkDevice = () => {
      const coarse = window.matchMedia("(pointer: coarse)").matches;
      const uaMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(
        navigator.userAgent,
      );
      setIsMobile(coarse || uaMobile);
    };
    checkDevice();
    window.addEventListener("resize", checkDevice);
    return () => window.removeEventListener("resize", checkDevice);
  }, []);

  const stopCamera = useCallback(() => {
    const instance = html5QrRef.current;
    html5QrRef.current = null;
    if (instance) {
      const cleanup = async () => {
        try {
          if (instance.isScanning) {
            await instance.stop();
          }
          instance.clear();
        } catch {
          // Ignore already stopped
        }
      };
      void cleanup();
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const lookupBarcode = useCallback(async (rawCode: string) => {
    const clean = rawCode.replace(/\D/g, "");
    if (clean.length < 6) {
      setBarcodeError("Entre un code-barres valide (au moins 6 chiffres).");
      return;
    }

    setBarcodeError(null);
    setScannedQrText(null);
    setLoadingBarcode(true);
    setScannedProduct(null);

    try {
      const res = await fetch(`/api/foods/barcode/${encodeURIComponent(clean)}`);
      const data = (await res.json()) as {
        product?: FoodItem;
        error?: string;
      };
      if (!res.ok || !data.product) {
        setBarcodeError(data.error ?? "Produit introuvable sur Open Food Facts.");
        return;
      }
      setScannedProduct(data.product);
      setProductGrams(String(data.product.defaultServingGrams));
    } catch {
      setBarcodeError("Erreur réseau lors de la recherche du code-barres.");
    } finally {
      setLoadingBarcode(false);
    }
  }, []);

  // Démarre Html5Qrcode dès que le conteneur caméra est monté (compatible iPhone Safari/PWA + Android)
  useEffect(() => {
    if (!cameraActive) return;

    let cancelled = false;
    handlingScanRef.current = false;

    async function bootScanner() {
      try {
        const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import(
          "html5-qrcode"
        );
        if (cancelled) return;

        const container = document.getElementById(QR_READER_ELEMENT_ID);
        if (!container) return;

        const scanner = new Html5Qrcode(QR_READER_ELEMENT_ID, {
          formatsToSupport: [
            Html5QrcodeSupportedFormats.QR_CODE,
            Html5QrcodeSupportedFormats.EAN_13,
            Html5QrcodeSupportedFormats.EAN_8,
            Html5QrcodeSupportedFormats.UPC_A,
            Html5QrcodeSupportedFormats.UPC_E,
            Html5QrcodeSupportedFormats.CODE_128,
            Html5QrcodeSupportedFormats.DATA_MATRIX,
          ],
          verbose: false,
        }) as unknown as Html5QrcodeInstance;

        html5QrRef.current = scanner;

        await scanner.start(
          { facingMode: "environment" },
          {
            fps: 12,
            qrbox: { width: 250, height: 170 },
            disableFlip: false,
          },
          (decodedText) => {
            if (handlingScanRef.current) return;
            handlingScanRef.current = true;
            stopCamera();

            const extractedBarcode = extractBarcodeFromScan(decodedText);
            if (extractedBarcode) {
              setBarcodeInput(extractedBarcode);
              void lookupBarcode(extractedBarcode);
            } else {
              setScannedQrText(decodedText);
              setBarcodeError(null);
              notify("QR Code lu !");
            }
          },
          () => {
            // Frame sans code détecté : on continue silencieusement
          },
        );
      } catch {
        if (!cancelled) {
          setCameraError(
            "Impossible d'ouvrir la caméra. Vérifie l'autorisation caméra (en HTTPS sur Vercel) ou saisis le code ci-dessous.",
          );
          setCameraActive(false);
        }
      }
    }

    void bootScanner();

    return () => {
      cancelled = true;
    };
  }, [cameraActive, lookupBarcode, stopCamera]);

  function startBarcodeCamera() {
    setCameraError(null);
    setScannedQrText(null);
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setCameraError(
        "Accès caméra non disponible sur ce navigateur (nécessite HTTPS sur téléphone).",
      );
      return;
    }
    setCameraActive(true);
  }

  async function handlePhotoSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setPhotoError(null);
    setDetectedItems([]);
    setScanningPhoto(true);

    try {
      const compressed = await compressImageToBase64(file);
      setPreviewUrl(compressed.previewUrl);

      const res = await fetch("/api/ai/scan-plate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageBase64: compressed.base64,
          mimeType: compressed.mimeType,
        }),
      });
      const data = (await res.json()) as Partial<PlateScanResponse> & {
        error?: string;
        message?: string;
      };

      if (!res.ok || !data.items) {
        setPhotoError(
          data.message ?? data.error ?? "Impossible d'analyser cette photo.",
        );
        return;
      }

      setPlateTitle(data.dishTitle ?? "Assiette analysée");
      setPlateNotes(data.notes ?? "");
      setDetectedItems(
        data.items.map((item) => ({ ...item, selected: true })),
      );
    } catch {
      setPhotoError("Erreur lors du traitement de la photo.");
    } finally {
      setScanningPhoto(false);
    }
  }

  const plateSummary = useMemo(() => {
    const selected = detectedItems.filter((i) => i.selected);
    return sumNutrition(
      selected.map((item) =>
        scaleNutrition(item.nutritionPer100g, item.estimatedGrams),
      ),
    );
  }, [detectedItems]);

  function handleAddPlateItemsToDiary() {
    const selected = detectedItems.filter((i) => i.selected && i.estimatedGrams > 0);
    if (selected.length === 0) return;

    const date = todayIso || formatLocalDateIso();
    for (const item of selected) {
      const food: FoodItem = {
        id: `ai-plate:${item.id}`,
        source: "ai_estimated",
        name: item.name,
        brand: "Photo IA",
        category: plateTitle || "Assiette scannée",
        baseUnit: "g",
        defaultServingGrams: item.estimatedGrams,
        defaultServingLabel: `${item.estimatedGrams} g`,
        nutritionPer100g: item.nutritionPer100g,
      };
      addFoodToMeal({
        date,
        mealType: activeMealType,
        food,
        quantityGrams: item.estimatedGrams,
      });
    }

    notify(
      `${selected.length} aliment(s) ajouté(s) au ${MEAL_TYPES.find((m) => m.id === activeMealType)?.label.toLowerCase()} !`,
    );
    setDetectedItems([]);
    setPreviewUrl(null);
  }

  const parsedProductGrams = Number.parseFloat(productGrams);
  const validProductGrams =
    Number.isFinite(parsedProductGrams) && parsedProductGrams > 0
      ? parsedProductGrams
      : 0;

  const scannedPreviewTotals = useMemo(() => {
    if (!scannedProduct || validProductGrams <= 0) return null;
    return scaleNutrition(scannedProduct.nutritionPer100g, validProductGrams);
  }, [scannedProduct, validProductGrams]);

  function handleAddBarcodeProduct() {
    if (!scannedProduct || validProductGrams <= 0) return;
    addFoodToMeal({
      date: todayIso || formatLocalDateIso(),
      mealType: activeMealType,
      food: scannedProduct,
      quantityGrams: validProductGrams,
    });
    notify(
      `${validProductGrams} ${scannedProduct.baseUnit} de "${scannedProduct.name}" ajouté au journal !`,
    );
    setScannedProduct(null);
    setBarcodeInput("");
  }

  return (
    <div className="space-y-6">
      {/* En-tête */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Scanner IA &amp; Code-barres
          </h1>
          <p className="text-sm text-muted-foreground">
            {isMobile
              ? "Prends ton assiette en photo ou scanne un code-barres pour remplir ton journal en quelques secondes."
              : "Recherche un produit par code-barres depuis ton PC, ou utilise la version téléphone pour photographier ton assiette."}
          </p>
        </div>

        {/* Sélecteur d'onglet */}
        <div className="inline-flex shrink-0 self-start rounded-xl border border-border bg-card p-1 sm:self-auto">
          <button
            type="button"
            onClick={() => {
              stopCamera();
              setActiveTab("photo");
            }}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors",
              activeTab === "photo"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Camera className="h-3.5 w-3.5" />
            Photo d&apos;assiette IA
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("barcode")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors",
              activeTab === "barcode"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <ScanBarcode className="h-3.5 w-3.5" />
            Code-barres
          </button>
        </div>
      </div>

      {toast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm font-medium text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* =================================================================== */}
      {/* ONGLET 1 : PHOTO D'ASSIETTE IA                                      */}
      {/* =================================================================== */}
      {activeTab === "photo" && (
        <>
          {!isMobile ? (
            /* VERSION PC : Pas de prise de photo, indication version téléphone */
            <Card>
              <CardContent className="flex flex-col items-center gap-4 py-12 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                  <Smartphone className="h-7 w-7" />
                </div>
                <div className="max-w-md space-y-1.5">
                  <h2 className="text-lg font-bold">
                    Utilise la version téléphone pour prendre une photo
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    La prise de photo d&apos;assiette par IA est dédiée à la version mobile afin de photographier directement tes repas à table.
                  </p>
                </div>

                <div className="flex flex-wrap justify-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setActiveTab("barcode")}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90"
                  >
                    <ScanBarcode className="h-4 w-4" />
                    Saisir un code-barres
                  </button>
                  <Link
                    href="/foods"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-4 py-2 text-xs font-medium text-foreground hover:bg-muted"
                  >
                    <Search className="h-4 w-4" />
                    Rechercher un aliment
                  </Link>
                </div>
              </CardContent>
            </Card>
          ) : (
            /* VERSION TÉLÉPHONE : Prise de photo + Analyse Gemini Vision */
            <div className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-primary" />
                    Photographier mon assiette
                  </CardTitle>
                  <CardDescription>
                    L&apos;IA détecte chaque aliment visible et estime son grammage. Tu pourras tout ajuster avant validation.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-primary/40 bg-primary/5 p-6 text-center transition-colors hover:bg-primary/10">
                    <Camera className="h-8 w-8 text-primary" />
                    <span className="text-sm font-semibold text-foreground">
                      Prendre une photo de mon repas
                    </span>
                    <span className="text-xs text-muted-foreground">
                      Ouvre l&apos;appareil photo du téléphone
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={handlePhotoSelected}
                      className="hidden"
                    />
                  </label>

                  {previewUrl && (
                    <div className="relative overflow-hidden rounded-2xl border border-border">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={previewUrl}
                        alt="Aperçu de l'assiette"
                        className="max-h-64 w-full object-cover"
                      />
                      {scanningPhoto && (
                        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/60 text-white backdrop-blur-xs">
                          <Loader2 className="h-7 w-7 animate-spin" />
                          <span className="text-xs font-semibold">
                            Analyse de ton assiette par Gemini Vision...
                          </span>
                        </div>
                      )}
                    </div>
                  )}

                  {photoError && (
                    <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{photoError}</span>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Écran de validation éditable des aliments détectés */}
              {detectedItems.length > 0 && (
                <Card className="border-primary/30">
                  <CardHeader>
                    <CardTitle>{plateTitle}</CardTitle>
                    <CardDescription>
                      {plateNotes ||
                        "Vérifie et ajuste les grammages avant d'ajouter au journal."}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                      {MEAL_TYPES.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setMealTypeOverride(m.id)}
                          className={cn(
                            "rounded-xl border px-2.5 py-1.5 text-xs font-medium",
                            activeMealType === m.id
                              ? "border-primary bg-primary/10 text-primary"
                              : "border-border bg-background text-muted-foreground",
                          )}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>

                    <ul className="space-y-2">
                      {detectedItems.map((item) => {
                        const scaled = scaleNutrition(
                          item.nutritionPer100g,
                          item.estimatedGrams,
                        );
                        return (
                          <li
                            key={item.id}
                            className={cn(
                              "flex flex-wrap items-center justify-between gap-2 rounded-xl border p-2.5",
                              item.selected
                                ? "border-border bg-background"
                                : "border-border/50 bg-muted/30 opacity-60",
                            )}
                          >
                            <button
                              type="button"
                              onClick={() =>
                                setDetectedItems((prev) =>
                                  prev.map((d) =>
                                    d.id === item.id
                                      ? { ...d, selected: !d.selected }
                                      : d,
                                  ),
                                )
                              }
                              className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                            >
                              <span
                                className={cn(
                                  "flex h-5 w-5 shrink-0 items-center justify-center rounded-md border",
                                  item.selected
                                    ? "border-primary bg-primary text-primary-foreground"
                                    : "border-border bg-card text-transparent",
                                )}
                              >
                                <Check className="h-3.5 w-3.5" />
                              </span>
                              <div className="min-w-0">
                                <p className="truncate text-sm font-medium">
                                  {item.name}
                                </p>
                                <p className="tabular-nums text-xs text-muted-foreground">
                                  {scaled.calories} kcal • P {scaled.protein}g •
                                  G {scaled.carbs}g • L {scaled.fat}g
                                </p>
                              </div>
                            </button>

                            <div className="flex items-center gap-1.5">
                              <input
                                type="number"
                                min={1}
                                step={5}
                                value={item.estimatedGrams}
                                onChange={(e) => {
                                  const val = Number.parseFloat(e.target.value);
                                  if (!Number.isFinite(val) || val <= 0) return;
                                  setDetectedItems((prev) =>
                                    prev.map((d) =>
                                      d.id === item.id
                                        ? { ...d, estimatedGrams: val }
                                        : d,
                                    ),
                                  );
                                }}
                                className="w-20 rounded-lg border border-border bg-card px-2 py-1 text-right text-sm font-semibold tabular-nums outline-none focus:border-primary"
                              />
                              <span className="text-xs text-muted-foreground">
                                g
                              </span>
                            </div>
                          </li>
                        );
                      })}
                    </ul>

                    <div className="flex items-center justify-between rounded-xl bg-muted/50 px-3 py-2 text-xs tabular-nums">
                      <span className="font-semibold">Total sélectionné</span>
                      <span>
                        <strong>{plateSummary.calories} kcal</strong> • P{" "}
                        {plateSummary.protein}g • G {plateSummary.carbs}g • L{" "}
                        {plateSummary.fat}g
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={handleAddPlateItemsToDiary}
                      className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:opacity-90"
                    >
                      <Plus className="h-4 w-4" />
                      Ajouter au{" "}
                      {MEAL_TYPES.find(
                        (m) => m.id === activeMealType,
                      )?.label.toLowerCase()}
                    </button>
                  </CardContent>
                </Card>
              )}
            </div>
          )}
        </>
      )}

      {/* =================================================================== */}
      {/* ONGLET 2 : CODE-BARRES (Caméra sur mobile + Saisie EAN-13 partout)  */}
      {/* =================================================================== */}
      {activeTab === "barcode" && (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ScanBarcode className="h-4 w-4 text-primary" />
                Recherche par code-barres (Open Food Facts)
              </CardTitle>
              <CardDescription>
                {isMobile
                  ? "Scanne directement avec la caméra ou tape les chiffres sous le code-barres."
                  : "Tape les chiffres sous le code-barres (EAN-13). Pour le scan caméra en direct, utilise la version téléphone."}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Caméra code-barres uniquement sur mobile */}
              {isMobile && (
                <div className="space-y-3">
                  {!cameraActive ? (
                    <button
                      type="button"
                      onClick={startBarcodeCamera}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:opacity-90"
                    >
                      <Camera className="h-4 w-4" />
                      Ouvrir le scanner caméra
                    </button>
                  ) : (
                    <div className="space-y-2">
                      <div className="overflow-hidden rounded-2xl border border-primary/40 bg-black">
                        <div
                          id={QR_READER_ELEMENT_ID}
                          className="min-h-[260px] w-full"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={stopCamera}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-border px-3 py-2 text-xs font-medium text-muted-foreground hover:bg-muted"
                      >
                        <VideoOff className="h-3.5 w-3.5" />
                        Fermer la caméra
                      </button>
                    </div>
                  )}

                  {cameraError && (
                    <p className="text-xs text-amber-700 dark:text-amber-300">
                      {cameraError}
                    </p>
                  )}
                </div>
              )}

              {/* Saisie manuelle EAN-13 (PC & Mobile) */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void lookupBarcode(barcodeInput);
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  inputMode="numeric"
                  value={barcodeInput}
                  onChange={(e) => setBarcodeInput(e.target.value)}
                  placeholder="Ex : 3017620422003"
                  className="flex-1 rounded-xl border border-border bg-background px-3.5 py-2 text-sm tabular-nums outline-none focus:border-primary"
                />
                <button
                  type="submit"
                  disabled={loadingBarcode || barcodeInput.trim().length < 6}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
                >
                  {loadingBarcode ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Search className="h-3.5 w-3.5" />
                  )}
                  Chercher
                </button>
              </form>

              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                <span>Tester un exemple :</span>
                {[
                  { label: "Nutella", code: "3017620422003" },
                  { label: "Coca-Cola", code: "5449000000996" },
                  { label: "Danone Skyr", code: "3033491485756" },
                ].map((ex) => (
                  <button
                    key={ex.code}
                    type="button"
                    onClick={() => {
                      setBarcodeInput(ex.code);
                      void lookupBarcode(ex.code);
                    }}
                    className="rounded-md bg-muted px-2 py-0.5 font-medium text-foreground hover:bg-muted/80"
                  >
                    {ex.label}
                  </button>
                ))}
              </div>

              {barcodeError && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-400">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{barcodeError}</span>
                </div>
              )}

              {scannedQrText && (
                <div className="space-y-1.5 rounded-xl border border-primary/30 bg-primary/5 p-3 text-xs">
                  <p className="font-semibold text-primary">QR Code détecté :</p>
                  {/^https?:\/\//i.test(scannedQrText) ? (
                    <a
                      href={scannedQrText}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="break-all font-medium text-foreground underline hover:text-primary"
                    >
                      {scannedQrText}
                    </a>
                  ) : (
                    <p className="break-all text-foreground">{scannedQrText}</p>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Résultat produit scanné */}
          {scannedProduct && scannedPreviewTotals && (
            <Card className="border-primary/30">
              <CardHeader>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <CardTitle>{scannedProduct.name}</CardTitle>
                    <CardDescription>
                      {scannedProduct.brand ?? "Produit Open Food Facts"} • Code{" "}
                      {scannedProduct.barcode}
                      {scannedProduct.nutriScore
                        ? ` • Nutri-Score ${scannedProduct.nutriScore}`
                        : ""}
                    </CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  {MEAL_TYPES.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setMealTypeOverride(m.id)}
                      className={cn(
                        "rounded-xl border px-2.5 py-1.5 text-xs font-medium",
                        activeMealType === m.id
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border bg-background text-muted-foreground",
                      )}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    step={5}
                    value={productGrams}
                    onChange={(e) => setProductGrams(e.target.value)}
                    className="w-24 rounded-xl border border-border bg-background px-3 py-2 text-sm font-bold tabular-nums outline-none focus:border-primary"
                  />
                  <span className="text-xs text-muted-foreground">
                    {scannedProduct.baseUnit}
                  </span>
                  {[scannedProduct.defaultServingGrams, 50, 100, 150].map(
                    (preset, idx) => (
                      <button
                        key={`${preset}-${idx}`}
                        type="button"
                        onClick={() => setProductGrams(String(preset))}
                        className="rounded-lg bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground hover:text-foreground"
                      >
                        {idx === 0
                          ? `Portion (${preset}${scannedProduct.baseUnit})`
                          : `${preset}${scannedProduct.baseUnit}`}
                      </button>
                    ),
                  )}
                </div>

                <div className="grid grid-cols-4 gap-2 rounded-xl bg-muted/50 p-3 text-center tabular-nums">
                  <div>
                    <p className="text-base font-bold text-orange-600 dark:text-orange-400">
                      {scannedPreviewTotals.calories}
                    </p>
                    <p className="text-[10px] text-muted-foreground">kcal</p>
                  </div>
                  <div>
                    <p className="text-base font-bold text-emerald-600 dark:text-emerald-400">
                      {scannedPreviewTotals.protein}g
                    </p>
                    <p className="text-[10px] text-muted-foreground">Prot.</p>
                  </div>
                  <div>
                    <p className="text-base font-bold text-sky-600 dark:text-sky-400">
                      {scannedPreviewTotals.carbs}g
                    </p>
                    <p className="text-[10px] text-muted-foreground">Gluc.</p>
                  </div>
                  <div>
                    <p className="text-base font-bold text-amber-600 dark:text-amber-400">
                      {scannedPreviewTotals.fat}g
                    </p>
                    <p className="text-[10px] text-muted-foreground">Lip.</p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={validProductGrams <= 0}
                  onClick={handleAddBarcodeProduct}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" />
                  Ajouter au{" "}
                  {MEAL_TYPES.find(
                    (m) => m.id === activeMealType,
                  )?.label.toLowerCase()}
                </button>
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
