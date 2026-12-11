/**
 * Client IA unifié pour EatScanAI.
 * Utilise Google Gemini en priorité, avec secours automatique sur
 * NVIDIA NIM (`nvidia/nemotron-3.5-lightning-30b-a3b`) et Neon AI Gateway.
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
  provider: "gemini" | "nvidia-nim" | "groq" | "neon-gateway";
}

function stripThinkTags(text: string): string {
  return text.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
}

async function callGoogleGenerateContent(
  url: string,
  options: CallAiOptions,
  disableThinking = false,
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
        ...(disableThinking ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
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

async function callOpenAiCompatibleChat(
  endpoint: string,
  token: string,
  models: string[],
  options: CallAiOptions,
): Promise<string | null> {
  const messages = [
    { role: "system", content: options.systemPrompt },
    ...options.messages.map((m) => ({ role: m.role, content: m.content })),
  ];

  for (const model of models) {
    const isNvidia = endpoint.includes("nvidia.com");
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
          ...(isNvidia
            ? { chat_template_kwargs: { enable_thinking: false } }
            : {}),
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
      const rawContent = data.choices?.[0]?.message?.content;
      if (rawContent) {
        const cleaned = stripThinkTags(rawContent);
        if (cleaned) return cleaned;
      }
    } catch {
      // Essaie le modèle suivant
    }
  }
  return null;
}

async function callNvidiaNim(
  apiKey: string,
  options: CallAiOptions,
): Promise<string | null> {
  return callOpenAiCompatibleChat(
    "https://integrate.api.nvidia.com/v1/chat/completions",
    apiKey,
    [
      "nvidia/nemotron-3.5-lightning-30b-a3b",
      "nvidia/nemotron-3.5-super-vl-120b-a12b",
    ],
    options,
  );
}

async function callNeonGateway(
  baseUrl: string,
  token: string,
  options: CallAiOptions,
): Promise<string | null> {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  return callOpenAiCompatibleChat(
    `${cleanBase}/v1/chat/completions`,
    token,
    ["gemini-3.5-flash", "claude-opus-4-6", "claude-opus-4-5"],
    options,
  );
}

export async function callAiModel(
  options: CallAiOptions,
): Promise<CallAiResult | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();

  // 1. Google Gemini API — modèles 3.5 Flash / Flash-Lite en priorité
  if (apiKey) {
    const models = ["gemini-3.5-flash-lite", "gemini-3.5-flash"];
    for (const model of models) {
      try {
        const text = await callGoogleGenerateContent(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
          options,
          model === "gemini-3.5-flash",
        );
        if (text) return { text, provider: "gemini" };
      } catch {
        // Essaie le modèle suivant
      }
    }
  }

  // 2. Fallback NVIDIA NIM gratuit si configuré
  const nvidiaKey = process.env.NVIDIA_API_KEY?.trim();
  if (nvidiaKey) {
    const text = await callNvidiaNim(nvidiaKey, options);
    if (text) return { text, provider: "nvidia-nim" };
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
