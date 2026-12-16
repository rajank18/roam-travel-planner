import { NextResponse } from "next/server";
import { getServerEnv, hasAnyLlmKey } from "@/lib/config/env";

export async function GET() {
  const env = getServerEnv();
  return NextResponse.json({
    ok: true,
    llmConfigured: hasAnyLlmKey(env),
    primaryProvider: env.LLM_PRIMARY_PROVIDER,
    fallbackProvider: env.LLM_FALLBACK_PROVIDER,
  });
}
