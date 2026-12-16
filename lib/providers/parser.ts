import { z } from "zod";

export const FinalAgentOutputSchema = z.object({
  reply: z.string().trim().min(1).max(3000),
  spokenSummary: z.string().trim().min(1).max(400).optional(),
  followUpQuestions: z.array(z.string().trim().min(1).max(200)).max(2).default([]),
});

export type FinalAgentOutput = {
  reply: string;
  spokenSummary: string;
  followUpQuestions: string[];
};

/**
 * Strips markdown code fences and trailing commas to recover JSON from LLM output.
 */
export function extractJsonCandidate(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }

  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;

  const firstBrace = candidate.indexOf("{");
  const lastBrace = candidate.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return candidate.slice(firstBrace, lastBrace + 1);
  }

  return candidate;
}

/**
 * Parses a JSON object safely, removing trailing commas if initial JSON.parse fails.
 */
export function parseJsonObject(raw: string): Record<string, unknown> | null {
  const candidate = extractJsonCandidate(raw);
  if (!candidate) {
    return null;
  }

  const attempts = [
    candidate,
    // Remove trailing commas before closing braces/brackets, a common LLM JSON slip.
    candidate.replace(/,\s*([}\]])/g, "$1"),
  ];

  for (const text of attempts) {
    try {
      const parsed: unknown = JSON.parse(text);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // Try next repair attempt.
    }
  }

  return null;
}

/**
 * Produces a short, voice-friendly summary (<= 2 sentences, <= 220 chars).
 */
export function summarizeForSpeech(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) {
    return "";
  }
  const sentences = clean.match(/[^.!?]+[.!?]+/g);
  const firstTwo = sentences ? sentences.slice(0, 2).join(" ").trim() : clean;
  if (firstTwo.length <= 220) {
    return firstTwo;
  }
  return `${firstTwo.slice(0, 217).trimEnd()}...`;
}

/**
 * Parses the LLM's final response into a validated FinalAgentOutput.
 * Falls back to treating clean non-JSON prose as the reply so free models
 * that ignore JSON formatting still produce a usable response.
 */
export function parseFinalAgentOutput(rawText: string): {
  output: FinalAgentOutput | null;
  usedFallbackPlainText: boolean;
} {
  const obj = parseJsonObject(rawText);
  if (obj) {
    const parsed = FinalAgentOutputSchema.safeParse(obj);
    if (parsed.success) {
      return {
        output: {
          reply: parsed.data.reply,
          spokenSummary: parsed.data.spokenSummary ?? summarizeForSpeech(parsed.data.reply),
          followUpQuestions: parsed.data.followUpQuestions,
        },
        usedFallbackPlainText: false,
      };
    }
  }

  const plain = rawText.replace(/```(?:json)?/gi, "").replace(/```/g, "").trim();
  // Avoid treating broken JSON fragments as user-facing prose.
  if (plain && !plain.startsWith("{")) {
    const reply = plain.slice(0, 3000);
    return {
      output: {
        reply,
        spokenSummary: summarizeForSpeech(reply),
        followUpQuestions: [],
      },
      usedFallbackPlainText: true,
    };
  }

  return { output: null, usedFallbackPlainText: false };
}
