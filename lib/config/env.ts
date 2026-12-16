import { z } from "zod";

export const ProviderNameSchema = z.enum(["gemini", "groq", "openrouter"]);
export type ProviderName = z.infer<typeof ProviderNameSchema>;

const RawEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  LLM_PRIMARY_PROVIDER: ProviderNameSchema.default("gemini"),
  LLM_FALLBACK_PROVIDER: ProviderNameSchema.default("groq"),
  GEMINI_API_KEY: z.string().trim().optional().default(""),
  GEMINI_MODEL: z.string().trim().min(1).default("gemini-2.5-flash"),
  GROQ_API_KEY: z.string().trim().optional().default(""),
  GROQ_MODEL: z.string().trim().min(1).default("llama-3.3-70b-versatile"),
  OPENROUTER_API_KEY: z.string().trim().optional().default(""),
  OPENROUTER_MODEL: z.string().trim().min(1).default("meta-llama/llama-3.3-70b-instruct:free"),
  OPENROUTER_FALLBACK_API_KEY: z.string().trim().optional().default(""),
  OPENROUTER_FALLBACK_MODEL: z.string().trim().optional().default(""),
  NOMINATIM_USER_AGENT: z
    .string()
    .trim()
    .min(5)
    .default("RoamTravelPlanner/1.0 (https://github.com/example/roam)"),
  OSRM_BASE_URL: z.string().url().default("https://router.project-osrm.org"),
  APP_URL: z.string().url().default("http://localhost:3000"),
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().min(1).max(1000).default(20),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).max(3600000).default(60000),
});

export type ServerEnv = z.infer<typeof RawEnvSchema>;

let cachedEnv: ServerEnv | null = null;

/**
 * Validates and returns server-only environment configuration.
 * Throws a structured error without exposing secret values if configuration is invalid.
 */
export function getServerEnv(source: Record<string, string | undefined> = process.env): ServerEnv {
  // Always re-parse when an explicit source is passed (e.g. unit tests).
  if (source === process.env && cachedEnv) {
    return cachedEnv;
  }

  const parsed = RawEnvSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid server environment configuration: ${issues}`);
  }

  if (source === process.env) {
    cachedEnv = parsed.data;
  }
  return parsed.data;
}

/**
 * Returns true if at least one LLM provider key is configured.
 * Kept separate from getServerEnv so health checks and builds work before keys are added.
 */
export function hasAnyLlmKey(env: ServerEnv): boolean {
  return Boolean(
    env.GEMINI_API_KEY ||
      env.GROQ_API_KEY ||
      env.OPENROUTER_API_KEY ||
      env.OPENROUTER_FALLBACK_API_KEY,
  );
}

/**
 * Clears the cached env object (intended for tests).
 */
export function resetServerEnvCache(): void {
  cachedEnv = null;
}
