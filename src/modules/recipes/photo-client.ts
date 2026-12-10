"use client";

const TARGET_WIDTH = 800;
const TARGET_HEIGHT = 450;
const RETRY_WIDTH = 640;
const RETRY_HEIGHT = 360;
const TARGET_MAX_BYTES = 300 * 1024;

function estimateBase64Bytes(dataUrl: string): number {
  const base64 = dataUrl.split(",")[1] ?? "";
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

function renderCoverCanvas(
  img: HTMLImageElement,
  targetW: number,
  targetH: number,
  quality: number,
): string {
  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas 2D non supporté par ce navigateur.");
  }

  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  if (srcW <= 0 || srcH <= 0) {
    throw new Error("Dimensions d'image invalides.");
  }

  // Recadrage centré au ratio 16:9
  const targetRatio = targetW / targetH;
  const srcRatio = srcW / srcH;

  let cropW = srcW;
  let cropH = srcH;
  let cropX = 0;
  let cropY = 0;

  if (srcRatio > targetRatio) {
    cropW = Math.round(srcH * targetRatio);
    cropX = Math.round((srcW - cropW) / 2);
  } else if (srcRatio < targetRatio) {
    cropH = Math.round(srcW / targetRatio);
    cropY = Math.round((srcH - cropH) / 2);
  }

  ctx.drawImage(img, cropX, cropY, cropW, cropH, 0, 0, targetW, targetH);

  const webpDataUrl = canvas.toDataURL("image/webp", quality);
  if (webpDataUrl.startsWith("data:image/webp")) {
    return webpDataUrl;
  }

  // Safari / anciens navigateurs : fallback JPEG
  return canvas.toDataURL("image/jpeg", quality);
}

/**
 * Redimensionne et compresse une photo de plat côté client (recadrage 16:9, 800×450 WebP
 * ou fallback JPEG, <= 300 Ko) avant stockage ou upload.
 */
export async function compressRecipePhoto(
  file: File,
): Promise<{ dataUrl: string; byteSize: number }> {
  if (file.type && !file.type.startsWith("image/")) {
    throw new Error("Sélectionne un fichier image (JPG, PNG ou WebP).");
  }

  const objectUrl = URL.createObjectURL(file);

  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        let dataUrl = renderCoverCanvas(img, TARGET_WIDTH, TARGET_HEIGHT, 0.78);
        let byteSize = estimateBase64Bytes(dataUrl);

        if (byteSize > TARGET_MAX_BYTES) {
          dataUrl = renderCoverCanvas(img, RETRY_WIDTH, RETRY_HEIGHT, 0.65);
          byteSize = estimateBase64Bytes(dataUrl);
        }

        if (byteSize > 350 * 1024) {
          reject(
            new Error(
              "Cette photo reste trop volumineuse après compression (max 350 Ko).",
            ),
          );
          return;
        }

        resolve({ dataUrl, byteSize });
      } catch (err) {
        reject(
          err instanceof Error
            ? err
            : new Error("Impossible de compresser la photo."),
        );
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Impossible de lire ce fichier image."));
    };

    img.src = objectUrl;
  });
}
