import type { ProviderName } from "@/lib/config/env";

export interface LlmToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface LlmToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export interface LlmMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  toolCallId?: string;
  toolName?: string;
  toolCalls?: LlmToolCall[];
}

export interface LlmGenerateRequest {
  messages: LlmMessage[];
  tools?: LlmToolDefinition[];
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
}

export interface LlmResponse {
  content: string;
  toolCalls: LlmToolCall[];
  provider: ProviderName;
  model: string;
  finishReason: "stop" | "tool_calls" | "length" | "error";
}

export type LlmErrorCode =
  | "RATE_LIMITED"
  | "TIMEOUT"
  | "UPSTREAM_ERROR"
  | "AUTH_ERROR"
  | "MALFORMED_OUTPUT"
  | "NO_PROVIDER_CONFIGURED";

export class LlmProviderError extends Error {
  readonly code: LlmErrorCode;
  readonly provider: ProviderName | "none";
  readonly statusCode?: number;
  readonly retryable: boolean;

  constructor(params: {
    message: string;
    code: LlmErrorCode;
    provider: ProviderName | "none";
    statusCode?: number;
    retryable: boolean;
  }) {
    super(params.message);
    this.name = "LlmProviderError";
    this.code = params.code;
    this.provider = params.provider;
    this.statusCode = params.statusCode;
    this.retryable = params.retryable;
  }
}

export interface LlmProvider {
  readonly name: ProviderName;
  readonly model: string;
  isConfigured(): boolean;
  generate(request: LlmGenerateRequest): Promise<LlmResponse>;
}

export function classifyHttpError(
  status: number,
  provider: ProviderName,
  detail: string,
): LlmProviderError {
  if (status === 429) {
    return new LlmProviderError({
      message: `${provider} rate limited (429): ${detail}`,
      code: "RATE_LIMITED",
      provider,
      statusCode: status,
      retryable: true,
    });
  }
  if (status === 401 || status === 403) {
    return new LlmProviderError({
      message: `${provider} authentication error (${status})`,
      code: "AUTH_ERROR",
      provider,
      statusCode: status,
      retryable: false,
    });
  }
  return new LlmProviderError({
    message: `${provider} upstream error (${status}): ${detail}`,
    code: "UPSTREAM_ERROR",
    provider,
    statusCode: status,
    retryable: status >= 500 || status === 408,
  });
}

export function isAbortOrTimeoutError(err: unknown): boolean {
  return (
    err instanceof Error &&
    (err.name === "AbortError" || err.name === "TimeoutError" || /timed? ?out/i.test(err.message))
  );
}
