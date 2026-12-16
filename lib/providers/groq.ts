import type { LlmGenerateRequest, LlmProvider, LlmResponse } from "./llm";
import { generateOpenAiCompatible } from "./openaiCompatible";

const GROQ_ENDPOINT = "https://api.groq.com/openai/v1/chat/completions";

export class GroqProvider implements LlmProvider {
  readonly name = "groq" as const;
  readonly model: string;
  private readonly apiKey: string;

  constructor(apiKey: string, model: string) {
    this.apiKey = apiKey;
    this.model = model;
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
        endpoint: GROQ_ENDPOINT,
      },
      request,
    );
  }
}
