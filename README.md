# Roam — Voice-First AI Travel Planning Agent

**Roam** is a ₹0-budget, voice-first AI travel planner built with **Next.js (App Router)**, **TypeScript (strict)**, **Tailwind CSS**, **Web Speech API**, **Leaflet + OpenStreetMap**, and free-tier LLMs (**Gemini / Groq / OpenRouter `:free`**).

Its defining feature is **patch-based itinerary modification**: asking Roam to *"remove the second stop"*, *"make it 1 day"*, or *"reduce budget to ₹2,000"* applies a minimal diff to the typed `TripState` instead of regenerating from scratch.

## Architecture & Principles

- **Structured `TripState` as Source of Truth:** `lib/types/trip.ts` + `lib/state/tripReducer.ts`
- **Tool-Based Agent Loop (`MAX_ITERATIONS = 5`):** `lib/agent/loop.ts` with Zod-validated inputs/outputs, 1-shot JSON repair, and prompt-injection delimiters (`lib/agent/sanitize.ts`)
- **Provider Abstraction & Automatic Fallback:** `lib/providers/fallback.ts` fails over automatically between Gemini, Groq, and OpenRouter `:free` on 429/timeout/errors
- **Deterministic INR Budget Math:** `lib/tools/budget.ts` (the LLM never calculates numbers)
- **Zero-Cost Geo & Knowledge APIs:** Nominatim (1 req/sec limiter), Overpass API, Wikipedia REST summaries, OSRM routing with Haversine estimate fallback, and bounded LRU+TTL caching

## Setup & Local Development

1. Copy `.env.example` to `.env.local` and add at least one free-tier API key:
   ```bash
   cp .env.example .env.local
   ```
   - `GEMINI_API_KEY` (Google AI Studio)
   - `GROQ_API_KEY` (Groq Console)
   - `OPENROUTER_API_KEY` (OpenRouter `:free` models)
2. Install dependencies and run the dev server:
   ```bash
   npm install
   npm run dev
   ```
3. Open `http://localhost:3000`.

## Testing & Verification

```bash
npm run typecheck      # TypeScript strict check
npm run lint           # ESLint
npm test               # Vitest unit, integration & React Testing Library suites
npm run build          # Production Next.js build
npx playwright test    # End-to-end trip plan -> modify -> save -> reload test
```

For voice-specific flows, follow [`docs/VOICE_TEST_SCRIPT.md`](./docs/VOICE_TEST_SCRIPT.md).

## Security

- All LLM keys stay server-side in `lib/config/env.ts`; never exposed via `NEXT_PUBLIC_`.
- Per-IP sliding-window rate limiting and 64KB body cap on `POST /api/agent`.
- SSRF host allowlist in `lib/tools/rateLimit.ts`.
- Strict CSP, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, and `Permissions-Policy` headers in `next.config.ts`.
- Share links (`#trip=...`) encode only a non-PII trip summary validated with Zod on load.
