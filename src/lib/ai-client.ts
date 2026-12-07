/**
 * Client IA unifié pour EatScanAI.
 * Supporte automatiquement :
 * 1. Vertex AI Express Mode (`GEMINI_API_KEY` commençant par `AQ.`)
 * 2. Google AI Studio (`GEMINI_API_KEY` commençant par `AIza`)
 * 3. Neon AI Gateway (`NEON_AI_GATEWAY_BASE_URL` + `NEON_AI_GATEWAY_TOKEN`)
 */

export interface AiChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface CallAiOptions {
  systemPrompt: string;
  messages: AiChatMessage[];
  jsonMode?: boolean;
  temperature?: number;
  timeoutMs?: number;
}

export interface CallAiResult {
  text: string;
  provider: "vertex" | "gemini" | "neon-gateway";
}

async function callGoogleGenerateContent(
  url: string,
  options: CallAiOptions,
): Promise<string | null> {
  const contents = options.messages.map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }],
  }));

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: options.systemPrompt }],
      },
      contents,
      generationConfig: {
        ...(options.jsonMode ? { responseMimeType: "application/json" } : {}),
        temperature: options.temperature ?? 0.4,
      },
    }),
    signal: AbortSignal.timeout(options.timeoutMs ?? 22000),
  });

  if (!res.ok) {
    return null;
  }

  const data = (await res.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };
  return data.candidates?.[0]?.content?.parts?.[0]?.text ?? null;
}

async function callNeonGateway(
  baseUrl: string,
  token: string,
  options: CallAiOptions,
): Promise<string | null> {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  const endpoints = [
    `${cleanBase}/chat/completions`,
    `${cleanBase}/v1/chat/completions`,
  ];
  const models = ["google/gemini-2.5-flash", "openai/gpt-4o-mini", "gpt-4o-mini"];

  const messages = [
    { role: "system", content: options.systemPrompt },
    ...options.messages.map((m) => ({ role: m.role, content: m.content })),
  ];

  for (const endpoint of endpoints) {
    for (const model of models) {
      try {
        const res = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            model,
            messages,
            temperature: options.temperature ?? 0.4,
            ...(options.jsonMode
              ? { response_format: { type: "json_object" } }
              : {}),
          }),
          signal: AbortSignal.timeout(options.timeoutMs ?? 20000),
        });
        if (!res.ok) continue;
        const data = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const content = data.choices?.[0]?.message?.content;
        if (content) return content;
      } catch {
        // Essaie la combinaison suivante
      }
    }
  }
  return null;
}

export async function callAiModel(
  options: CallAiOptions,
): Promise<CallAiResult | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const isVertexExpressKey = Boolean(apiKey?.startsWith("AQ."));

  // 1. Si clé Vertex AI Express Mode (`AQ.`), on appelle aiplatform.googleapis.com en priorité
  if (apiKey && isVertexExpressKey) {
    const vertexModels = ["gemini-2.5-flash", "gemini-2.0-flash"];
    for (const model of vertexModels) {
      try {
        const text = await callGoogleGenerateContent(
          `https://aiplatform.googleapis.com/v1/publishers/google/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
          options,
        );
        if (text) return { text, provider: "vertex" };
      } catch {
        // Essaie le modèle suivant
      }
    }
  }

  // 2. Google AI Studio (`AIza...` ou secours)
  if (apiKey) {
    const studioModels = ["gemini-2.5-flash", "gemini-2.0-flash"];
    for (const model of studioModels) {
      try {
        const text = await callGoogleGenerateContent(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
          options,
        );
        if (text) return { text, provider: "gemini" };
      } catch {
        // Essaie le modèle suivant
      }
    }
  }

  // 3. Fallback Neon AI Gateway si configuré
  const gatewayUrl = process.env.NEON_AI_GATEWAY_BASE_URL?.trim();
  const gatewayToken = process.env.NEON_AI_GATEWAY_TOKEN?.trim();
  if (gatewayUrl && gatewayToken) {
    const text = await callNeonGateway(gatewayUrl, gatewayToken, options);
    if (text) return { text, provider: "neon-gateway" };
  }

  return null;
}
