import type { ProviderName } from "@/lib/config/env";
import {
  classifyHttpError,
  isAbortOrTimeoutError,
  type LlmGenerateRequest,
  type LlmMessage,
  type LlmResponse,
  type LlmToolCall,
  LlmProviderError,
} from "./llm";
import { parseJsonObject } from "./parser";

interface OpenAiCompatibleConfig {
  provider: ProviderName;
  model: string;
  apiKey: string;
  endpoint: string;
  extraHeaders?: Record<string, string>;
}

interface OpenAiResponsePayload {
  choices?: Array<{
    finish_reason?: string | null;
    message?: {
      content?: string | null;
      tool_calls?: Array<{
        id?: string;
        function?: {
          name?: string;
          arguments?: string;
        };
      }>;
    };
  }>;
}

function toOpenAiMessages(messages: LlmMessage[]): Array<Record<string, unknown>> {
  return messages.map((msg) => {
    if (msg.role === "tool") {
      return {
        role: "tool",
        tool_call_id: msg.toolCallId ?? "call_0",
        content: msg.content,
      };
    }
    if (msg.role === "assistant" && msg.toolCalls && msg.toolCalls.length > 0) {
      return {
        role: "assistant",
        content: msg.content || null,
        tool_calls: msg.toolCalls.map((call) => ({
          id: call.id,
          type: "function",
          function: {
            name: call.name,
            arguments: JSON.stringify(call.arguments),
          },
        })),
      };
    }
    return {
      role: msg.role,
      content: msg.content,
    };
  });
}

/**
 * Executes a chat completion against any OpenAI-compatible endpoint (Groq, OpenRouter).
 */
export async function generateOpenAiCompatible(
  config: OpenAiCompatibleConfig,
  request: LlmGenerateRequest,
): Promise<LlmResponse> {
  if (!config.apiKey) {
    throw new LlmProviderError({
      message: `${config.provider} API key is not configured`,
      code: "AUTH_ERROR",
      provider: config.provider,
      retryable: false,
    });
  }

  const body: Record<string, unknown> = {
    model: config.model,
    messages: toOpenAiMessages(request.messages),
    temperature: request.temperature ?? 0.2,
    max_tokens: request.maxTokens ?? 1200,
  };

  if (request.tools && request.tools.length > 0) {
    body.tools = request.tools.map((tool) => ({
      type: "function",
      function: {
        name: tool.name,
        description: tool.description,
        parameters: tool.parameters,
      },
    }));
    body.tool_choice = "auto";
  }

  let response: Response;
  try {
    response = await fetch(config.endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.apiKey}`,
        ...config.extraHeaders,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(request.timeoutMs ?? 8000),
    });
  } catch (err) {
    if (isAbortOrTimeoutError(err)) {
      throw new LlmProviderError({
        message: `${config.provider} request timed out`,
        code: "TIMEOUT",
        provider: config.provider,
        retryable: true,
      });
    }
    throw new LlmProviderError({
      message: `${config.provider} network error: ${err instanceof Error ? err.message : "unknown"}`,
      code: "UPSTREAM_ERROR",
      provider: config.provider,
      retryable: true,
    });
  }

  if (!response.ok) {
    const detail = (await response.text().catch(() => "")).slice(0, 200);
    throw classifyHttpError(response.status, config.provider, detail);
  }

  const payload = (await response.json()) as OpenAiResponsePayload;
  const choice = payload.choices?.[0];
  const rawMessage = choice?.message;
  if (!rawMessage) {
    throw new LlmProviderError({
      message: `${config.provider} returned empty choices`,
      code: "MALFORMED_OUTPUT",
      provider: config.provider,
      retryable: true,
    });
  }

  const toolCalls: LlmToolCall[] = [];
  for (const [idx, tc] of (rawMessage.tool_calls ?? []).entries()) {
    const name = tc.function?.name?.trim();
    if (!name) continue;
    const parsedArgs = parseJsonObject(tc.function?.arguments ?? "{}") ?? {};
    toolCalls.push({
      id: tc.id ?? `call_${idx}`,
      name,
      arguments: parsedArgs,
    });
  }

  const finishReason =
    toolCalls.length > 0
      ? "tool_calls"
      : choice?.finish_reason === "length"
        ? "length"
        : "stop";

  return {
    content: (rawMessage.content ?? "").trim(),
    toolCalls,
    provider: config.provider,
    model: config.model,
    finishReason,
  };
}
