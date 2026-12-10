import { callAiModel } from "@/lib/ai-client";
import type { MealType } from "@/modules/diary";
import {
  enqueuePendingRecipePhoto,
  listPendingRecipePhotoJobs,
  saveUploadedRecipePhoto,
  updatePendingRecipePhotoJob,
} from "./photo-storage";
import {
  MAX_AI_RECIPE_PHOTO_BYTES,
  detectImageMimeFromBuffer,
  parseRecipePhotoDataUrl,
} from "./photo-validation";

type GenerationAttempt =
  | { ok: true; dataUrl: string; provider: "cloudflare-flux" | "gemini-image" }
  | { ok: false; quotaExceeded: boolean; error: string };

/**
 * Construit un prompt photo culinaire fidèle en anglais (<= 25 mots sur le plat + style maison EatScanAI).
 */
async function buildFoodPhotographyPrompt(
  name: string,
  ingredients: string[],
): Promise<string> {
  const fallbackDish = `${name}${ingredients.length > 0 ? ` with ${ingredients.slice(0, 5).join(", ")}` : ""}`;

  let dishDescription = fallbackDish;
  try {
    const aiRes = await callAiModel({
      systemPrompt:
        "Write a concise English description (max 25 words) of ONLY the exact plated dish and its visible ingredients. Plain text only, no quotes, no preamble.",
      messages: [
        {
          role: "user",
          content: `Dish: "${name}". Ingredients: ${ingredients.slice(0, 6).join(", ") || "none"}.`,
        },
      ],
      jsonMode: false,
      temperature: 0.2,
      timeoutMs: 4000,
    });
    const clean = aiRes?.text?.trim().replace(/^["']|["']$/g, "");
    if (clean && clean.length >= 8 && clean.length <= 240) {
      dishDescription = clean;
    }
  } catch {
    // Fallback déterministe ci-dessus
  }

  return `Editorial food photography in natural soft window daylight from the left, served on speckled stoneware ceramic plate or bowl on light oak wood table with neutral linen napkin, 3/4 overhead angle, sharp realistic appetizing photography, no text, no watermark, no hands: ${dishDescription}`;
}

/**
 * Fournisseur #1 (le moins coûteux) : Cloudflare Workers AI `@cf/black-forest-labs/flux-1-schnell`
 * - 10 000 Neurons gratuits / jour (~150–250 images/jour à 0 €, sans carte bancaire)
 * - ~0,00063 $/image au-delà (~0,63 $ pour 1 000 images).
 */
async function generateWithCloudflareFlux(
  prompt: string,
  timeoutMs: number,
): Promise<GenerationAttempt> {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const apiToken = process.env.CLOUDFLARE_API_TOKEN?.trim();
  if (!accountId || !apiToken) {
    return {
      ok: false,
      quotaExceeded: false,
      error: "CLOUDFLARE_NOT_CONFIGURED",
    };
  }

  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/@cf/black-forest-labs/flux-1-schnell`;

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        prompt: prompt.slice(0, 1800),
        steps: 4,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    const contentType = res.headers.get("content-type") ?? "";

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      const quotaHit =
        res.status === 429 ||
        /quota|neuron|limit|rate/i.test(errText);
      return {
        ok: false,
        quotaExceeded: quotaHit,
        error: `CLOUDFLARE_HTTP_${res.status}`,
      };
    }

    let buffer: Buffer | null = null;

    if (contentType.includes("application/json")) {
      const json = (await res.json()) as {
        success?: boolean;
        result?: { image?: string };
      };
      const base64 = json.result?.image?.trim();
      if (base64) {
        buffer = Buffer.from(base64, "base64");
      }
    } else if (contentType.startsWith("image/")) {
      const arrayBuf = await res.arrayBuffer();
      buffer = Buffer.from(arrayBuf);
    }

    if (!buffer) {
      return { ok: false, quotaExceeded: false, error: "CLOUDFLARE_EMPTY" };
    }

    const mime = detectImageMimeFromBuffer(buffer);
    if (!mime) {
      return { ok: false, quotaExceeded: false, error: "CLOUDFLARE_BAD_MAGIC" };
    }

    const dataUrl = `data:${mime};base64,${buffer.toString("base64")}`;
    const validated = parseRecipePhotoDataUrl(
      dataUrl,
      MAX_AI_RECIPE_PHOTO_BYTES,
    );
    if (!validated) {
      return { ok: false, quotaExceeded: false, error: "CLOUDFLARE_TOO_LARGE" };
    }

    return {
      ok: true,
      dataUrl: validated.normalizedDataUrl,
      provider: "cloudflare-flux",
    };
  } catch (err) {
    return {
      ok: false,
      quotaExceeded: false,
      error: `CLOUDFLARE_ERR:${err instanceof Error ? err.message.slice(0, 40) : "net"}`,
    };
  }
}

/**
 * Fournisseur #2 (secours optionnel) : Google Gemini Image via `GEMINI_API_KEY`.
 */
async function generateWithGeminiImage(
  prompt: string,
  timeoutMs: number,
): Promise<GenerationAttempt> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return {
      ok: false,
      quotaExceeded: false,
      error: "GEMINI_NOT_CONFIGURED",
    };
  }

  const models = ["gemini-3.1-flash-image-preview", "gemini-2.5-flash-image"];
  let quotaExceeded = false;
  let lastError = "GEMINI_EMPTY";

  for (const model of models) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              responseModalities: ["IMAGE"],
            },
          }),
          signal: AbortSignal.timeout(timeoutMs),
        },
      );

      if (!res.ok) {
        if (res.status === 429) quotaExceeded = true;
        lastError = `GEMINI_HTTP_${res.status}`;
        continue;
      }

      const data = (await res.json()) as {
        candidates?: Array<{
          content?: {
            parts?: Array<{
              inlineData?: { mimeType?: string; data?: string };
            }>;
          };
        }>;
      };

      const inline = data.candidates?.[0]?.content?.parts?.find(
        (p) => p.inlineData?.data,
      )?.inlineData;

      if (!inline?.data) {
        lastError = "GEMINI_NO_IMAGE";
        continue;
      }

      const buffer = Buffer.from(inline.data, "base64");
      const mime = detectImageMimeFromBuffer(buffer);
      if (!mime) {
        lastError = "GEMINI_BAD_MAGIC";
        continue;
      }

      const dataUrl = `data:${mime};base64,${buffer.toString("base64")}`;
      const validated = parseRecipePhotoDataUrl(
        dataUrl,
        MAX_AI_RECIPE_PHOTO_BYTES,
      );
      if (!validated) {
        lastError = "GEMINI_TOO_LARGE";
        continue;
      }

      return {
        ok: true,
        dataUrl: validated.normalizedDataUrl,
        provider: "gemini-image",
      };
    } catch (err) {
      lastError = `GEMINI_ERR:${err instanceof Error ? err.message.slice(0, 40) : "net"}`;
    }
  }

  return { ok: false, quotaExceeded, error: lastError };
}

export async function generateAiRecipePhoto(params: {
  name: string;
  ingredients: string[];
  timeoutMs?: number;
}): Promise<GenerationAttempt> {
  const timeoutMs = params.timeoutMs ?? 12_000;
  const prompt = await buildFoodPhotographyPrompt(
    params.name,
    params.ingredients,
  );

  const cloudflare = await generateWithCloudflareFlux(prompt, timeoutMs);
  if (cloudflare.ok) return cloudflare;

  const gemini = await generateWithGeminiImage(prompt, timeoutMs);
  if (gemini.ok) return gemini;

  return {
    ok: false,
    quotaExceeded: cloudflare.quotaExceeded || gemini.quotaExceeded,
    error:
      cloudflare.error !== "CLOUDFLARE_NOT_CONFIGURED"
        ? cloudflare.error
        : gemini.error,
  };
}

/**
 * Tente une génération IA immédiate ; en cas d'indisponibilité ou de quota atteint,
 * place la recette en file d'attente différée pour traitement sous 24h par le cron.
 */
export async function generateOrQueueRecipePhoto(params: {
  recipeId: string;
  name: string;
  ingredients: string[];
  mealType?: MealType;
}): Promise<{
  status: "ready" | "pending";
  imageUrl: string;
  provider: string | null;
}> {
  const attempt = await generateAiRecipePhoto({
    name: params.name,
    ingredients: params.ingredients,
    timeoutMs: 12_000,
  });

  if (attempt.ok) {
    const saved = await saveUploadedRecipePhoto(
      params.recipeId,
      attempt.dataUrl,
      MAX_AI_RECIPE_PHOTO_BYTES,
    );
    if (saved) {
      return {
        status: "ready",
        imageUrl: `/api/recipes/photo/${encodeURIComponent(params.recipeId)}?v=${Date.now()}`,
        provider: attempt.provider,
      };
    }
  }

  await enqueuePendingRecipePhoto(params.recipeId, {
    name: params.name,
    ingredients: params.ingredients,
    mealType: params.mealType,
    attempts: 1,
    queuedAt: new Date().toISOString(),
    lastError: attempt.ok ? "DB_SAVE_FAILED" : attempt.error,
  });

  return {
    status: "pending",
    imageUrl: `/api/recipes/photo/${encodeURIComponent(params.recipeId)}`,
    provider: null,
  };
}

/**
 * Traite les photos en file d'attente (appelé par le cron quotidien Vercel 03:00 UTC).
 */
export async function processPendingRecipePhotoJobs(options?: {
  maxJobs?: number;
  timeBudgetMs?: number;
}): Promise<{
  scanned: number;
  succeeded: number;
  failed: number;
  quotaStopped: boolean;
}> {
  const maxJobs = options?.maxJobs ?? 6;
  const timeBudgetMs = options?.timeBudgetMs ?? 8_000;
  const startedAt = Date.now();

  const pendingJobs = await listPendingRecipePhotoJobs(maxJobs);
  let succeeded = 0;
  let failed = 0;
  let quotaStopped = false;

  for (let i = 0; i < pendingJobs.length; i += 2) {
    if (Date.now() - startedAt >= timeBudgetMs) break;

    const batch = pendingJobs.slice(i, i + 2);
    const results = await Promise.all(
      batch.map(async ({ recipeId, job }) => {
        const res = await generateAiRecipePhoto({
          name: job.name,
          ingredients: job.ingredients,
          timeoutMs: 6_500,
        });

        if (res.ok) {
          const saved = await saveUploadedRecipePhoto(
            recipeId,
            res.dataUrl,
            MAX_AI_RECIPE_PHOTO_BYTES,
          );
          if (saved) {
            return { ok: true as const, quotaExceeded: false };
          }
        }

        await updatePendingRecipePhotoJob(recipeId, {
          ...job,
          attempts: job.attempts + 1,
          lastError: res.ok ? "DB_SAVE_FAILED" : res.error,
        });

        return {
          ok: false as const,
          quotaExceeded: !res.ok && res.quotaExceeded,
        };
      }),
    );

    for (const item of results) {
      if (item.ok) {
        succeeded += 1;
      } else {
        failed += 1;
        if (item.quotaExceeded) {
          quotaStopped = true;
        }
      }
    }

    if (quotaStopped) break;
  }

  return {
    scanned: pendingJobs.length,
    succeeded,
    failed,
    quotaStopped,
  };
}
