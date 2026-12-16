import type { LlmGenerateRequest, LlmProvider, LlmResponse } from "./llm";
import { generateOpenAiCompatible } from "./openaiCompatible";

const OPENROUTER_ENDPOINT = "https://openrouter.ai/api/v1/chat/completions";

export class OpenRouterProvider implements LlmProvider {
  readonly name = "openrouter" as const;
  readonly model: string;
  private readonly apiKey: string;
  private readonly appUrl: string;

  constructor(apiKey: string, model: string, appUrl: string) {
    this.apiKey = apiKey;
    this.model = model;
    this.appUrl = appUrl;
  }

  isConfigured(): boolean {
    return Boolean(this.apiKey);
  }

  generate(request: LlmGenerateRequest): Promise<LlmResponse> {
    return generateOpenAiCompatible(
      {
        provider: this.name,
        model: this.model,
        apiKey: this.apiKey,
        endpoint: OPENROUTER_ENDPOINT,
        extraHeaders: {
          "HTTP-Referer": this.appUrl,
          "X-Title": "Roam Voice Travel Planner",
        },
      },
      request,
    );
  }
}
