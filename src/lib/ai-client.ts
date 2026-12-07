/**
 * Client IA unifié pour EatScanAI.
 * Utilise Gemini 3.5 Flash (`gemini-3.5-flash` / `gemini-3.5-flash-lite`) via Google AI,
 * avec secours automatique sur Neon AI Gateway si configuré.
 */

export interface AiChatMessage {
  role: "user" | "assistant";
}

export interface CallAiOptions {
  systemPrompt: string;
  messages: Array<{ role: "user" | "assistant"; content: string }>;
  jsonMode?: boolean;
  temperature?: number;
  timeoutMs?: number;
}

export interface CallAiResult {
  text: string;
  provider: "gemini" | "neon-gateway";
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
  const endpoint = `${cleanBase}/v1/chat/completions`;
  const models = ["gemini-3.5-flash", "claude-opus-4-6", "claude-opus-4-5"];

  const messages = [
    { role: "system", content: options.systemPrompt },
    ...options.messages.map((m) => ({ role: m.role, content: m.content })),
  ];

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
      // Essaie le modèle suivant
    }
  }
  return null;
}

export async function callAiModel(
  options: CallAiOptions,
): Promise<CallAiResult | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();

  // 1. Google Gemini API — gemini-3.5-flash-lite en priorité (~0.9s, 13x plus rapide que 3.5-flash)
  if (apiKey) {
    const models = ["gemini-3.5-flash-lite", "gemini-3.5-flash"];
    for (const model of models) {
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

  // 2. Fallback Neon AI Gateway si configuré
  const gatewayUrl = process.env.NEON_AI_GATEWAY_BASE_URL?.trim();
  const gatewayToken = process.env.NEON_AI_GATEWAY_TOKEN?.trim();
  if (gatewayUrl && gatewayToken) {
    const text = await callNeonGateway(gatewayUrl, gatewayToken, options);
    if (text) return { text, provider: "neon-gateway" };
  }

  return null;
}
