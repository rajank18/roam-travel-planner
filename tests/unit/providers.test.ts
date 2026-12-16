import { afterEach, describe, expect, it, vi } from "vitest";
import { getServerEnv } from "@/lib/config/env";
import { createDefaultLlmClient, FallbackLlmClient } from "@/lib/providers/fallback";
import { GeminiProvider } from "@/lib/providers/gemini";
import { GroqProvider } from "@/lib/providers/groq";
import { LlmProviderError } from "@/lib/providers/llm";
import { OpenRouterProvider } from "@/lib/providers/openrouter";
import { parseFinalAgentOutput, parseJsonObject } from "@/lib/providers/parser";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("parseJsonObject & parseFinalAgentOutput", () => {
  it("extracts JSON from markdown fences and repairs trailing commas", () => {
    const raw = 'Sure! ```json\n{"reply": "Added a stop.", "followUpQuestions": ["Want food?",],}\n```';
    const parsed = parseFinalAgentOutput(raw);
    expect(parsed.usedFallbackPlainText).toBe(false);
    expect(parsed.output?.reply).toBe("Added a stop.");
    expect(parsed.output?.followUpQuestions).toEqual(["Want food?"]);
    expect(parsed.output?.spokenSummary).toBe("Added a stop.");
  });

  it("falls back to plain text when the model skips JSON formatting", () => {
    const parsed = parseFinalAgentOutput("I trimmed your trip to 1 day. Let me know if you want changes.");
    expect(parsed.usedFallbackPlainText).toBe(true);
    expect(parsed.output?.reply).toContain("trimmed your trip");
    expect(parsed.output?.spokenSummary.length).toBeGreaterThan(0);
  });

  it("returns null for broken JSON fragments", () => {
    expect(parseJsonObject('{"reply": "broken')).toBeNull();
    expect(parseFinalAgentOutput('{"reply": "broken').output).toBeNull();
  });
});

describe("GeminiProvider", () => {
  it("sends x-goog-api-key header and parses functionCall responses", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [
            {
              finishReason: "STOP",
              content: {
                parts: [
                  {
                    functionCall: {
                      name: "searchPlaces",
                      args: { query: "Hampi", limit: 5 },
                    },
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      ),
    );

    const provider = new GeminiProvider("gem-test-key", "gemini-2.5-flash");
    const res = await provider.generate({
      messages: [{ role: "user", content: "Find places in Hampi" }],
      tools: [{ name: "searchPlaces", description: "Search", parameters: { type: "object" } }],
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [, init] = fetchSpy.mock.calls[0];
    expect((init?.headers as Record<string, string>)["x-goog-api-key"]).toBe("gem-test-key");
    expect(res.finishReason).toBe("tool_calls");
    expect(res.toolCalls[0]).toMatchObject({
      name: "searchPlaces",
      arguments: { query: "Hampi", limit: 5 },
    });
  });

  it("classifies 429 as retryable RATE_LIMITED", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response("quota exceeded", { status: 429 }));

    const provider = new GeminiProvider("gem-test-key", "gemini-2.5-flash");
    await expect(
      provider.generate({ messages: [{ role: "user", content: "Hi" }] }),
    ).rejects.toMatchObject({
      code: "RATE_LIMITED",
      retryable: true,
    });
  });
});

describe("GroqProvider & OpenRouterProvider", () => {
  it("parses OpenAI-compatible tool_calls and content", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          choices: [
            {
              finish_reason: "tool_calls",
              message: {
                content: "",
                tool_calls: [
                  {
                    id: "call_1",
                    function: {
                      name: "calculateBudget",
                      arguments: '{"durationDays": 2, "travellersCount": 2,}',
                    },
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      ),
    );

    const groq = new GroqProvider("gsk_test", "llama-3.3-70b-versatile");
    const res = await groq.generate({ messages: [{ role: "user", content: "Budget?" }] });
    expect(res.provider).toBe("groq");
    expect(res.toolCalls[0].name).toBe("calculateBudget");
    expect(res.toolCalls[0].arguments).toEqual({ durationDays: 2, travellersCount: 2 });
  });

  it("sets OpenRouter attribution headers", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          choices: [{ finish_reason: "stop", message: { content: "Hello!" } }],
        }),
        { status: 200 },
      ),
    );

    const openrouter = new OpenRouterProvider("or_test", "meta-llama/llama-3.3-70b-instruct:free", "https://roam.app");
    const res = await openrouter.generate({ messages: [{ role: "user", content: "Hi" }] });
    expect(res.content).toBe("Hello!");
    const [, init] = fetchSpy.mock.calls[0];
    expect((init?.headers as Record<string, string>)["HTTP-Referer"]).toBe("https://roam.app");
  });
});

describe("FallbackLlmClient", () => {
  it("fails over from primary 429 to fallback provider", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response("rate limit", { status: 429 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            choices: [{ finish_reason: "stop", message: { content: '{"reply":"From Groq"}' } }],
          }),
          { status: 200 },
        ),
      );

    const client = new FallbackLlmClient([
      new GeminiProvider("gem-key", "gemini-2.5-flash"),
      new GroqProvider("groq-key", "llama-3.3-70b-versatile"),
    ]);

    const result = await client.generate({ messages: [{ role: "user", content: "Plan a trip" }] });
    expect(result.response.provider).toBe("groq");
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toContain("switched to groq");
  });

  it("throws NO_PROVIDER_CONFIGURED when no provider has a key", async () => {
    const client = new FallbackLlmClient([
      new GeminiProvider("", "gemini-2.5-flash"),
      new GroqProvider("", "llama-3.3-70b-versatile"),
    ]);

    expect(client.hasConfiguredProvider()).toBe(false);
    await expect(
      client.generate({ messages: [{ role: "user", content: "Hi" }] }),
    ).rejects.toBeInstanceOf(LlmProviderError);
  });

  it("fails over to OPENROUTER_FALLBACK_API_KEY when primary OpenRouter key returns 429", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response("rate limit", { status: 429 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            choices: [{ finish_reason: "stop", message: { content: '{"reply":"Backup OpenRouter"}' } }],
          }),
          { status: 200 },
        ),
      );

    const env = getServerEnv({
      NODE_ENV: "test",
      LLM_PRIMARY_PROVIDER: "openrouter",
      OPENROUTER_API_KEY: "or_primary",
      OPENROUTER_FALLBACK_API_KEY: "or_backup",
    });

    const client = createDefaultLlmClient(env);
    const result = await client.generate({ messages: [{ role: "user", content: "Plan a trip" }] });

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(result.response.provider).toBe("openrouter");
    expect(result.response.content).toContain("Backup OpenRouter");
    expect(result.warnings).toHaveLength(1);
  });
});
