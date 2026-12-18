import { NextResponse } from "next/server";
import { z } from "zod";
import { guardApiRequest, readJsonBodyWithLimit } from "@/lib/security";
import {
  buildPlateCacheKey,
  getCachedPlateScan,
  resolvePlateFoodLocally,
  setCachedPlateScan,
} from "@/modules/scanner/plate-resolver";
import type {
  PlateScanMode,
  PlateScanResponse,
} from "@/modules/scanner/types";

const requestSchema = z.object({
  imageBase64: z.string().min(100).max(2_200_000),
  mimeType: z
    .enum(["image/jpeg", "image/png", "image/webp"])
    .default("image/jpeg"),
  mode: z.enum(["eco", "hd"]).default("eco"),
  hint: z.string().trim().max(160).optional().default(""),
});

// Format JSON ultra-compact pour diviser par ~8 les tokens en sortie
const compactPlateSchema = z.object({
  t: z.string().min(1),
  n: z.string().optional().default(""),
  i: z
    .array(
      z.object({
        n: z.string().min(1),
        g: z.coerce.number().positive(),
        c: z.enum(["h", "m", "l"]).optional().default("m"),
        m: z.tuple([
          z.coerce.number().min(0),
          z.coerce.number().min(0),
          z.coerce.number().min(0),
          z.coerce.number().min(0),
        ]),
      }),
    )
    .min(1)
    .max(12),
});

function buildVisionPrompt(hint: string, mode: PlateScanMode): string {
  const hintLine = hint ? `\nIndice utilisateur: ${hint}` : "";
  const detailInstruction =
    mode === "hd"
      ? "Sois très précis sur chaque ingrédient, les sauces/huiles et le grammage visuel."
      : "Identifie chaque aliment visible et estime son poids en grammes.";

  return `${detailInstruction}${hintLine}
JSON strict uniquement:
{"t":"Titre court","n":"Remarque courte","i":[{"n":"Nom aliment français","g":150,"c":"h|m|l","m":[kcal100g,prot100g,gluc100g,lip100g]}]}`;
}

function parseCompactPayload(rawText: string) {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```$/i, "")
    .trim();

  return compactPlateSchema.safeParse(JSON.parse(cleaned));
}

async function callGeminiVision(params: {
  apiKey: string;
  model: string;
  prompt: string;
  imageBase64: string;
  mimeType: string;
  maxOutputTokens: number;
}): Promise<{ ok: true; text: string } | { ok: false; status: number }> {
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${params.model}:generateContent?key=${encodeURIComponent(params.apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: params.prompt },
              {
                inlineData: {
                  mimeType: params.mimeType,
                  data: params.imageBase64,
                },
              },
            ],
          },
        ],
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 0.1,
          maxOutputTokens: params.maxOutputTokens,
          ...(params.model === "gemini-3.5-flash"
            ? { thinkingConfig: { thinkingBudget: 0 } }
            : {}),
        },
      }),
      signal: AbortSignal.timeout(20000),
    },
  );

  if (!res.ok) {
    return { ok: false, status: res.status };
  }

  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) return { ok: false, status: 502 };
  return { ok: true, text };
}

async function callOpenAiCompatibleVision(params: {
  endpoint: string;
  apiKey: string;
  model: string;
  prompt: string;
  imageBase64: string;
  mimeType: string;
  maxTokens: number;
}): Promise<{ ok: true; text: string } | { ok: false; status: number }> {
  const isNvidia = params.endpoint.includes("nvidia.com");
  const res = await fetch(params.endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${params.apiKey}`,
    },
    body: JSON.stringify({
      model: params.model,
      temperature: 0.1,
      max_tokens: params.maxTokens,
      ...(isNvidia
        ? { chat_template_kwargs: { enable_thinking: false } }
        : {}),
      response_format: { type: "json_object" },
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: params.prompt },
            {
              type: "image_url",
              image_url: {
                url: `data:${params.mimeType};base64,${params.imageBase64}`,
              },
            },
          ],
        },
      ],
    }),
    signal: AbortSignal.timeout(20000),
  });

  if (!res.ok) {
    return { ok: false, status: res.status };
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content;
  if (!text) return { ok: false, status: 502 };
  return { ok: true, text };
}

/**
 * Analyse une photo d'assiette en mode ultra-économe en tokens :
 * - Cache SHA-256 (0 token si photo + indice déjà scannés)
 * - Mode `eco` (512px, Groq Vision / gemini-3.5-flash-lite / NVIDIA Nemotron 3.5 VL) ou `hd` (768px, gemini-3.5-flash / NVIDIA Nemotron 3.5 VL)
 * - Sortie JSON ultra-compacte (~55 tokens prompt + indice court optionnel)
 * - Enrichissement des 38 nutriments en local via Fast-Food / Supermarché / Ciqual (302 aliments à 0 token)
 */
export async function POST(request: Request) {
  const guard = await guardApiRequest(request, {
    bucket: "ai:scan-plate",
    rateLimit: { max: 15, windowMs: 60_000 },
    requireAuth: true,
    checkCsrf: true,
    requireOriginInProd: true,
  });
  if (!guard.ok) return guard.response;

  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const groqKey = process.env.GROQ_API_KEY?.trim();
  const nvidiaKey = process.env.NVIDIA_API_KEY?.trim();

  if (!geminiKey && !groqKey && !nvidiaKey) {
    return NextResponse.json(
      {
        error: "AI_NOT_CONFIGURED",
        message:
          "Clé API Gemini, Groq ou NVIDIA NIM manquante dans .env.local.",
      },
      { status: 503 },
    );
  }

  const bodyRes = await readJsonBodyWithLimit(request, 2.5 * 1024 * 1024);
  if (!bodyRes.ok) return bodyRes.response;

  const parsed = requestSchema.safeParse(bodyRes.data);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Image manquante ou format non pris en charge." },
      { status: 400 },
    );
  }

  const { imageBase64, mimeType, mode, hint } = parsed.data;
  const cacheKey = buildPlateCacheKey(imageBase64, mode, hint);
  const cached = getCachedPlateScan(cacheKey);
  if (cached) {
    return NextResponse.json({
      ...cached,
      cached: true,
    } satisfies PlateScanResponse);
  }

  const prompt = buildVisionPrompt(hint, mode);
  const maxOutputTokens = mode === "hd" ? 1024 : 750;

  type ProviderAttempt = {
    label: string;
    run: () => Promise<{ ok: true; text: string } | { ok: false; status: number }>;
  };

  const attempts: ProviderAttempt[] = [];
  const groqAttempt = (key: string): ProviderAttempt => ({
    label: "Groq Llama 4 Scout",
    run: () =>
      callOpenAiCompatibleVision({
        endpoint: "https://api.groq.com/openai/v1/chat/completions",
        apiKey: key,
        model: "meta-llama/llama-4-scout-17b-16e-instruct",
        prompt,
        imageBase64,
        mimeType,
        maxTokens: maxOutputTokens,
      }),
  });
  const nvidiaAttempt = (key: string): ProviderAttempt => ({
    label: "NVIDIA Nemotron 3.5 VL",
    run: () =>
      callOpenAiCompatibleVision({
        endpoint: "https://integrate.api.nvidia.com/v1/chat/completions",
        apiKey: key,
        model: "nvidia/nemotron-3.5-super-vl-120b-a12b",
        prompt,
        imageBase64,
        mimeType,
        maxTokens: maxOutputTokens,
      }),
  });

  if (mode === "eco") {
    if (groqKey) attempts.push(groqAttempt(groqKey));
    if (geminiKey) {
      attempts.push({
        label: "Gemini 3.5 Flash-Lite",
        run: () =>
          callGeminiVision({
            apiKey: geminiKey,
            model: "gemini-3.5-flash-lite",
            prompt,
            imageBase64,
            mimeType,
            maxOutputTokens,
          }),
      });
    }
    if (nvidiaKey) attempts.push(nvidiaAttempt(nvidiaKey));
    if (geminiKey) {
      attempts.push({
        label: "Gemini 3.5 Flash",
        run: () =>
          callGeminiVision({
            apiKey: geminiKey,
            model: "gemini-3.5-flash",
            prompt,
            imageBase64,
            mimeType,
            maxOutputTokens,
          }),
      });
    }
  } else {
    if (geminiKey) {
      attempts.push({
        label: "Gemini 3.5 Flash",
        run: () =>
          callGeminiVision({
            apiKey: geminiKey,
            model: "gemini-3.5-flash",
            prompt,
            imageBase64,
            mimeType,
            maxOutputTokens,
          }),
      });
    }
    if (nvidiaKey) attempts.push(nvidiaAttempt(nvidiaKey));
    if (geminiKey) {
      attempts.push({
        label: "Gemini 3.5 Flash-Lite",
        run: () =>
          callGeminiVision({
            apiKey: geminiKey,
            model: "gemini-3.5-flash-lite",
            prompt,
            imageBase64,
            mimeType,
            maxOutputTokens,
          }),
      });
    }
    if (groqKey) attempts.push(groqAttempt(groqKey));
  }

  let lastStatus = 502;
  const confMap = {
    h: "high",
    m: "medium",
    l: "low",
  } as const;

  for (const attempt of attempts) {
    try {
      const result = await attempt.run();
      if (!result.ok) {
        lastStatus = result.status;
        continue;
      }

      const validated = parseCompactPayload(result.text);
      if (!validated.success) continue;

      const payload: PlateScanResponse = {
        dishTitle: validated.data.t,
        notes: validated.data.n,
        mode,
        provider: attempt.label,
        cached: false,
        items: validated.data.i.map((item) => {
          const resolved = resolvePlateFoodLocally(item.n, item.m);
          return {
            id: crypto.randomUUID(),
            name: item.n,
            estimatedGrams: Math.round(item.g),
            confidence: confMap[item.c],
            nutritionPer100g: resolved.nutritionPer100g,
            nutritionSource: resolved.nutritionSource,
            matchedCatalogName: resolved.matchedCatalogName,
          };
        }),
      };

      setCachedPlateScan(cacheKey, payload);
      return NextResponse.json(payload);
    } catch {
      // Tente le fournisseur / modèle suivant
    }
  }

  return NextResponse.json(
    {
      error: "VISION_UNAVAILABLE",
      message: `Analyse photo indisponible pour le moment (code ${lastStatus}). Vérifie ta clé API ou utilise la recherche / le code-barres.`,
    },
    { status: 502 },
  );
}
