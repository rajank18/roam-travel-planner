import { NextRequest, NextResponse } from "next/server";
import { runAgentLoop } from "@/lib/agent/loop";
import { logStructured } from "@/lib/agent/sanitize";
import { getServerEnv } from "@/lib/config/env";
import { createDefaultLlmClient } from "@/lib/providers/fallback";
import { IpRateLimiter } from "@/lib/tools/rateLimit";
import { AgentRequestSchema, type ApiError } from "@/lib/types/api";

const MAX_BODY_BYTES = 64 * 1024;

let ipLimiter: IpRateLimiter | null = null;
function getIpLimiter(): IpRateLimiter {
  if (!ipLimiter) {
    const env = getServerEnv();
    ipLimiter = new IpRateLimiter(env.RATE_LIMIT_MAX_REQUESTS, env.RATE_LIMIT_WINDOW_MS);
  }
  return ipLimiter;
}

function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() || "unknown";
  }
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}

function errorResponse(
  status: number,
  code: string,
  message: string,
  requestId?: string,
  headers?: Record<string, string>,
): NextResponse<ApiError> {
  return NextResponse.json(
    {
      error: {
        code,
        message,
        requestId,
      },
    },
    { status, headers },
  );
}

export async function POST(req: NextRequest) {
  const startMs = Date.now();
  const contentLength = Number(req.headers.get("content-length") ?? "0");
  if (contentLength > MAX_BODY_BYTES) {
    return errorResponse(413, "PAYLOAD_TOO_LARGE", "Request body exceeds 64KB limit.");
  }

  const clientIp = getClientIp(req);
  const rate = getIpLimiter().check(clientIp);
  if (!rate.allowed) {
    return errorResponse(
      429,
      "RATE_LIMITED",
      `Too many requests. Please retry in ${rate.retryAfterSec}s.`,
      undefined,
      { "Retry-After": String(rate.retryAfterSec) },
    );
  }

  let rawBodyText: string;
  try {
    rawBodyText = await req.text();
  } catch {
    return errorResponse(400, "INVALID_BODY", "Unable to read request body.");
  }

  if (Buffer.byteLength(rawBodyText, "utf8") > MAX_BODY_BYTES) {
    return errorResponse(413, "PAYLOAD_TOO_LARGE", "Request body exceeds 64KB limit.");
  }

  let rawJson: unknown;
  try {
    rawJson = JSON.parse(rawBodyText);
  } catch {
    return errorResponse(400, "INVALID_JSON", "Request body must be valid JSON.");
  }

  const parsed = AgentRequestSchema.safeParse(rawJson);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return errorResponse(
      400,
      "VALIDATION_ERROR",
      `Invalid request: ${issue?.path.join(".") || "body"} ${issue?.message ?? ""}`.trim(),
    );
  }

  const { requestId, message, tripState, history } = parsed.data;
  logStructured("info", "agent_request_start", {
    requestId,
    historyCount: history.length,
    itineraryDays: tripState.itinerary.length,
  });

  try {
    const llmClient = createDefaultLlmClient();
    const result = await runAgentLoop(
      { requestId, message, tripState, history },
      { llmClient },
    );

    logStructured("info", "agent_request_complete", {
      requestId,
      status: result.status,
      toolCount: result.toolTrace.length,
      diffCount: result.diff.length,
      durationMs: Date.now() - startMs,
    });

    return NextResponse.json(result, {
      status: result.status === "rate_limited" ? 429 : 200,
      headers: {
        "X-Request-Id": requestId,
        "X-RateLimit-Remaining": String(rate.remaining),
      },
    });
  } catch (err) {
    logStructured("error", "agent_request_crash", {
      requestId,
      error: err instanceof Error ? err.message : "unknown",
    });
    return errorResponse(500, "INTERNAL_ERROR", "Unexpected server error.", requestId);
  }
}
