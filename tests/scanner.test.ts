import { beforeEach, describe, expect, it } from "vitest";
import {
  buildPlateCacheKey,
  clearPlateScanCache,
  getCachedPlateScan,
  resolvePlateFoodLocally,
  setCachedPlateScan,
} from "@/modules/scanner/plate-resolver";
import type { PlateScanResponse } from "@/modules/scanner/types";

describe("Module Scanner — Résolution locale & Cache", () => {
  beforeEach(() => {
    clearPlateScanCache();
  });

  it("associe des noms bruités ou pluriels aux bases locales vérifiées (0 token)", () => {
    const chicken = resolvePlateFoodLocally("Tranches de blanc de poulet grillé", [
      150, 28, 0, 3,
    ]);
    expect(chicken.nutritionSource).toBe("ciqual");
    expect(chicken.nutritionPer100g.protein).toBe(31);

    const bigMac = resolvePlateFoodLocally("Big Mac", [250, 12, 20, 12]);
    expect(bigMac.nutritionSource).toBe("fastfood");

    const hipro = resolvePlateFoodLocally("HiPRO yaourt à boire vanille", [
      70, 8, 6, 1,
    ]);
    expect(hipro.nutritionSource).toBe("supermarket");

    const shrimp = resolvePlateFoodLocally("Crevettes roses cuites", [
      90, 20, 0, 1,
    ]);
    expect(shrimp.nutritionSource).toBe("ciqual");
  });

  it("retourne le fallback ai_estimated proprement si l'aliment est inconnu", () => {
    const unknown = resolvePlateFoodLocally("Recette secrète xyz123", [
      210.4, 14.25, 18.66, 7.14,
    ]);
    expect(unknown.nutritionSource).toBe("ai_estimated");
    expect(unknown.nutritionPer100g.calories).toBe(210);
    expect(unknown.nutritionPer100g.protein).toBe(14.3);
    expect(unknown.nutritionPer100g.carbs).toBe(18.7);
    expect(unknown.nutritionPer100g.fat).toBe(7.1);
  });

  it("met en cache par empreinte SHA-256 (image + mode + indice)", () => {
    const sampleResponse: PlateScanResponse = {
      dishTitle: "Assiette Poulet & Riz",
      notes: "Portion équilibrée",
      mode: "eco",
      provider: "Gemini 2.5 Flash-Lite",
      items: [],
    };

    const keyEco = buildPlateCacheKey("abc123", "eco", "sans sauce");
    const keyHd = buildPlateCacheKey("abc123", "hd", "sans sauce");
    const keyOtherHint = buildPlateCacheKey("abc123", "eco", "sauce fromage");

    expect(keyEco).not.toBe(keyHd);
    expect(keyEco).not.toBe(keyOtherHint);
    expect(getCachedPlateScan(keyEco)).toBeNull();

    setCachedPlateScan(keyEco, sampleResponse);
    expect(getCachedPlateScan(keyEco)?.dishTitle).toBe("Assiette Poulet & Riz");
    expect(getCachedPlateScan(keyHd)).toBeNull();
  });
});
