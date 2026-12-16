const ALLOWED_EXTERNAL_HOSTS = new Set([
  "nominatim.openstreetmap.org",
  "overpass-api.de",
  "overpass.kumi.systems",
  "router.project-osrm.org",
  "en.wikipedia.org",
  "en.wikivoyage.org",
]);

/**
 * SSRF guard: only allow requests to explicitly allowlisted geo/knowledge hosts.
 */
export function assertAllowedExternalUrl(rawUrl: string): URL {
  const url = new URL(rawUrl);
  if (url.protocol !== "https:") {
    throw new Error(`Blocked non-HTTPS external URL: ${url.protocol}`);
  }
  if (!ALLOWED_EXTERNAL_HOSTS.has(url.hostname)) {
    throw new Error(`Blocked non-allowlisted external host: ${url.hostname}`);
  }
  return url;
}

/**
 * Sequential spacing limiter (used for Nominatim's ~1 req/sec usage policy).
 */
export class SequentialRateLimiter {
  private lastRunAt = 0;
  private queue: Promise<void> = Promise.resolve();
  private readonly minIntervalMs: number;

  constructor(minIntervalMs = 1050) {
    this.minIntervalMs = minIntervalMs;
  }

  schedule<T>(fn: () => Promise<T>): Promise<T> {
    const task = this.queue.then(async () => {
      const elapsed = Date.now() - this.lastRunAt;
      if (elapsed < this.minIntervalMs) {
        await new Promise((resolve) => setTimeout(resolve, this.minIntervalMs - elapsed));
      }
      this.lastRunAt = Date.now();
      return fn();
    });
    // Keep queue chain alive even if a task rejects.
    this.queue = task.then(
      () => undefined,
      () => undefined,
    );
    return task;
  }
}

/**
 * Per-IP sliding-window rate limiter for API routes.
 */
export class IpRateLimiter {
  private readonly hits = new Map<string, number[]>();
  private readonly maxRequests: number;
  private readonly windowMs: number;

  constructor(maxRequests = 20, windowMs = 60_000) {
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
  }

  check(ip: string, now = Date.now()): { allowed: boolean; remaining: number; retryAfterSec: number } {
    const cutoff = now - this.windowMs;
    const recent = (this.hits.get(ip) ?? []).filter((ts) => ts > cutoff);

    if (recent.length >= this.maxRequests) {
      const oldest = recent[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + this.windowMs - now) / 1000));
      this.hits.set(ip, recent);
      return { allowed: false, remaining: 0, retryAfterSec };
    }

    recent.push(now);
    this.hits.set(ip, recent);

    // Prevent unbounded growth across many IPs.
    if (this.hits.size > 2000) {
      const firstKey = this.hits.keys().next().value;
      if (firstKey !== undefined) {
        this.hits.delete(firstKey);
      }
    }

    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - recent.length),
      retryAfterSec: 0,
    };
  }

  clear(): void {
    this.hits.clear();
  }
}

export async function fetchWithTimeoutAndRetry(
  rawUrl: string,
  init: RequestInit = {},
  options: { timeoutMs?: number; retries?: number; backoffMs?: number } = {},
): Promise<Response> {
  const url = assertAllowedExternalUrl(rawUrl);
  const timeoutMs = options.timeoutMs ?? 3500;
  const retries = options.retries ?? 1;
  const backoffMs = options.backoffMs ?? 350;

  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await fetch(url.toString(), {
        ...init,
        signal: AbortSignal.timeout(timeoutMs),
      });
      if ((response.status === 429 || response.status >= 500) && attempt < retries) {
        await new Promise((resolve) => setTimeout(resolve, backoffMs * (attempt + 1)));
        continue;
      }
      return response;
    } catch (err) {
      lastError = err;
      if (attempt < retries) {
        await new Promise((resolve) => setTimeout(resolve, backoffMs * (attempt + 1)));
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error("External request failed");
}
