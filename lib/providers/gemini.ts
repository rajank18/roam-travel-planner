import {
  classifyHttpError,
  isAbortOrTimeoutError,
  type LlmGenerateRequest,
  type LlmMessage,
  type LlmProvider,
  LlmProviderError,
  type LlmResponse,
  type LlmToolCall,
} from "./llm";

interface GeminiPart {
  text?: string;
  functionCall?: {
    name?: string;
    args?: Record<string, unknown>;
  };
  functionResponse?: {
    name: string;
    response: Record<string, unknown>;
  };
}

interface GeminiResponsePayload {
  candidates?: Array<{
    finishReason?: string;
    content?: {
      parts?: GeminiPart[];
    };
  }>;
}

function toGeminiContents(messages: LlmMessage[]): {
  systemInstruction?: { parts: Array<{ text: string }> };
  contents: Array<{ role: "user" | "model"; parts: GeminiPart[] }>;
} {
  const systemParts: Array<{ text: string }> = [];
  const contents: Array<{ role: "user" | "model"; parts: GeminiPart[] }> = [];

  for (const msg of messages) {
    if (msg.role === "system") {
      systemParts.push({ text: msg.content });
      continue;
    }

    if (msg.role === "tool") {
      let responseObj: Record<string, unknown>;
      try {
        responseObj = JSON.parse(msg.content) as Record<string, unknown>;
      } catch {
        responseObj = { result: msg.content };
      }
      contents.push({
        role: "user",
        parts: [
          {
            functionResponse: {
              name: msg.toolName ?? "tool",
              response: responseObj,
            },
          },
        ],
      });
      continue;
    }

    if (msg.role === "assistant") {
      const parts: GeminiPart[] = [];
      if (msg.content) {
        parts.push({ text: msg.content });
      }
      for (const call of msg.toolCalls ?? []) {
        parts.push({
          functionCall: {
            name: call.name,
            args: call.arguments,
          },
        });
      }
      if (parts.length > 0) {
        contents.push({ role: "model", parts });
      }
      continue;
    }

    contents.push({ role: "user", parts: [{ text: msg.content }] });
  }

  return {
    systemInstruction: systemParts.length > 0 ? { parts: systemParts } : undefined,
    contents,
  };
}

export class GeminiProvider implements LlmProvider {
  readonly name = "gemini" as const;
  readonly model: string;
  private readonly apiKey: string;

  constructor(apiKey: string, model: string) {
    this.apiKey = apiKey;
    this.model = model;
  }

  isConfigured(): boolean {
    return Boolean(this.apiKey);
  }

  async generate(request: LlmGenerateRequest): Promise<LlmResponse> {
    if (!this.apiKey) {
      throw new LlmProviderError({
        message: "gemini API key is not configured",
        code: "AUTH_ERROR",
        provider: this.name,
        retryable: false,
      });
    }

    const { systemInstruction, contents } = toGeminiContents(request.messages);
    const body: Record<string, unknown> = {
      contents,
      generationConfig: {
        temperature: request.temperature ?? 0.2,
        maxOutputTokens: request.maxTokens ?? 1200,
      },
    };

    if (systemInstruction) {
      body.systemInstruction = systemInstruction;
    }

    if (request.tools && request.tools.length > 0) {
      body.tools = [
        {
          functionDeclarations: request.tools.map((t) => ({
            name: t.name,
            description: t.description,
            parameters: t.parameters,
          })),
        },
      ];
    }

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.model)}:generateContent`;

    let response: Response;
    try {
      response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          // Pass API key in header rather than URL query string so it never appears in logs.
          "x-goog-api-key": this.apiKey,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(request.timeoutMs ?? 8000),
      });
    } catch (err) {
      if (isAbortOrTimeoutError(err)) {
        throw new LlmProviderError({
          message: "gemini request timed out",
          code: "TIMEOUT",
          provider: this.name,
          retryable: true,
        });
      }
      throw new LlmProviderError({
        message: `gemini network error: ${err instanceof Error ? err.message : "unknown"}`,
        code: "UPSTREAM_ERROR",
        provider: this.name,
        retryable: true,
      });
    }

    if (!response.ok) {
      const detail = (await response.text().catch(() => "")).slice(0, 200);
      throw classifyHttpError(response.status, this.name, detail);
    }

    const payload = (await response.json()) as GeminiResponsePayload;
    const candidate = payload.candidates?.[0];
    const parts = candidate?.content?.parts ?? [];

    if (parts.length === 0) {
      throw new LlmProviderError({
        message: "gemini returned empty candidate parts",
        code: "MALFORMED_OUTPUT",
        provider: this.name,
        retryable: true,
      });
    }

    const textChunks: string[] = [];
    const toolCalls: LlmToolCall[] = [];

    for (const [idx, part] of parts.entries()) {
      if (part.text) {
        textChunks.push(part.text);
      }
      if (part.functionCall?.name) {
        toolCalls.push({
          id: `gemini_call_${idx}`,
          name: part.functionCall.name,
          arguments: part.functionCall.args ?? {},
        });
      }
    }

    return {
      content: textChunks.join("\n").trim(),
      toolCalls,
      provider: this.name,
      model: this.model,
      finishReason:
        toolCalls.length > 0
          ? "tool_calls"
          : candidate?.finishReason === "MAX_TOKENS"
            ? "length"
            : "stop",
    };
  }
}
