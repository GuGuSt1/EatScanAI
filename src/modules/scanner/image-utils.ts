"use client";

/**
 * Compresse et redimensionne une photo d'assiette côté client (max 512px, JPEG 0.68).
 * En dessous de 512px, Gemini Vision traite l'image en 1 seule tuile (~258 tokens)
 * au lieu de 4+ tuiles (>1000 tokens), réduisant la consommation de ~75%.
 */
export async function compressImageToBase64(
  file: File,
  maxDimension = 512,
): Promise<{ base64: string; mimeType: string; previewUrl: string }> {
  const previewUrl = URL.createObjectURL(file);

  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          const ratio = Math.min(maxDimension / width, maxDimension / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Canvas non supporté"));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.68);
        const base64 = dataUrl.split(",")[1] ?? "";
        resolve({ base64, mimeType: "image/jpeg", previewUrl });
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = () => reject(new Error("Impossible de lire l'image."));
    img.src = previewUrl;
  });
}
