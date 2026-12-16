import { getServerEnv, type ProviderName, type ServerEnv } from "@/lib/config/env";
import { GeminiProvider } from "./gemini";
import { GroqProvider } from "./groq";
import {
  type LlmGenerateRequest,
  type LlmProvider,
  LlmProviderError,
  type LlmResponse,
} from "./llm";
import { OpenRouterProvider } from "./openrouter";

export interface FallbackGenerateResult {
  response: LlmResponse;
  warnings: string[];
}

export class FallbackLlmClient {
  private readonly providers: LlmProvider[];

  constructor(providers: LlmProvider[]) {
    this.providers = providers.filter((p) => p.isConfigured());
  }

  hasConfiguredProvider(): boolean {
    return this.providers.length > 0;
  }

  async generate(request: LlmGenerateRequest): Promise<FallbackGenerateResult> {
    if (this.providers.length === 0) {
      throw new LlmProviderError({
        message: "No LLM provider API key is configured on the server.",
        code: "NO_PROVIDER_CONFIGURED",
        provider: "none",
        retryable: false,
      });
    }

    const warnings: string[] = [];
    let lastError: LlmProviderError | null = null;

    for (const [idx, provider] of this.providers.entries()) {
      // Retry up to 2 times in-place only when no fallback provider is configured.
      const maxAttempts = this.providers.length === 1 ? 3 : 1;
      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        try {
          const response = await provider.generate(request);
          if (idx > 0) {
            warnings.push(
              `Primary AI model was busy; switched to ${provider.name} (${provider.model}).`,
            );
          }
          return { response, warnings };
        } catch (err) {
          const providerErr =
            err instanceof LlmProviderError
              ? err
              : new LlmProviderError({
                  message: err instanceof Error ? err.message : "Unknown provider error",
                  code: "UPSTREAM_ERROR",
                  provider: provider.name,
                  retryable: true,
                });
          lastError = providerErr;

          if (providerErr.retryable && attempt < maxAttempts - 1) {
            const delayMs = providerErr.code === "RATE_LIMITED" ? 1200 * (attempt + 1) : 650;
            await new Promise((resolve) => setTimeout(resolve, delayMs));
            continue;
          }
          break;
        }
      }
      if (idx < this.providers.length - 1) {
        continue;
      }
    }

    throw (
      lastError ??
      new LlmProviderError({
        message: "All configured LLM providers failed.",
        code: "UPSTREAM_ERROR",
        provider: "none",
        retryable: true,
      })
    );
  }
}

export function createDefaultLlmClient(env: ServerEnv = getServerEnv()): FallbackLlmClient {
  const registry: Record<ProviderName, LlmProvider> = {
    gemini: new GeminiProvider(env.GEMINI_API_KEY, env.GEMINI_MODEL),
    groq: new GroqProvider(env.GROQ_API_KEY, env.GROQ_MODEL),
    openrouter: new OpenRouterProvider(env.OPENROUTER_API_KEY, env.OPENROUTER_MODEL, env.APP_URL),
  };

  const orderedNames: ProviderName[] = [
    env.LLM_PRIMARY_PROVIDER,
    env.LLM_FALLBACK_PROVIDER,
    "gemini",
    "groq",
    "openrouter",
  ];

  const seen = new Set<ProviderName>();
  const orderedProviders: LlmProvider[] = [];
  for (const name of orderedNames) {
    if (!seen.has(name)) {
      seen.add(name);
      orderedProviders.push(registry[name]);
    }
  }

  if (env.OPENROUTER_FALLBACK_API_KEY) {
    orderedProviders.push(
      new OpenRouterProvider(
        env.OPENROUTER_FALLBACK_API_KEY,
        env.OPENROUTER_FALLBACK_MODEL || env.OPENROUTER_MODEL,
        env.APP_URL,
      ),
    );
  }

  return new FallbackLlmClient(orderedProviders);
}
