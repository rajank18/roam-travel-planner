import { neutralizePromptInjection, sanitizeExternalText } from "@/lib/agent/sanitize";
import { getServerEnv } from "@/lib/config/env";
import {
  type PlaceCandidate,
  SearchPlacesInputSchema,
  type SearchPlacesOutput,
} from "@/lib/types/tools";
import type { StopCategory } from "@/lib/types/trip";
import { LruTtlCache } from "./cache";
import { fetchWithTimeoutAndRetry, SequentialRateLimiter } from "./rateLimit";

const placesCache = new LruTtlCache<SearchPlacesOutput>(200, 20 * 60 * 1000);
const wikiCache = new LruTtlCache<{ summary?: string; wikiUrl?: string; imageUrl?: string }>(
  250,
  60 * 60 * 1000,
);
const nominatimLimiter = new SequentialRateLimiter(1050);

interface NominatimItem {
  place_id?: number;
  lat?: string;
  lon?: string;
  display_name?: string;
  name?: string;
  type?: string;
  class?: string;
  extratags?: {
    wikipedia?: string;
  };
}

interface OverpassResponse {
  elements?: Array<{
    id?: number;
    type?: string;
    lat?: number;
    lon?: number;
    center?: { lat?: number; lon?: number };
    tags?: Record<string, string>;
  }>;
}

interface WikiSummaryResponse {
  extract?: string;
  thumbnail?: { source?: string };
  originalimage?: { source?: string };
  content_urls?: {
    desktop?: { page?: string };
  };
}

function inferCategory(cls?: string, type?: string, fallback?: StopCategory): StopCategory {
  if (fallback) return fallback;
  const combined = `${cls ?? ""} ${type ?? ""}`.toLowerCase();
  if (/restaurant|cafe|food|bakery|fast_food/.test(combined)) return "food";
  if (/hotel|hostel|guest_house|resort|camp_site/.test(combined)) return "stay";
  if (/park|waterfall|peak|beach|lake|forest|nature_reserve|viewpoint/.test(combined))
    return "nature";
  if (/temple|museum|monument|castle|ruins|heritage|church|mosque|fort/.test(combined))
    return "culture";
  if (/station|airport|bus_station|ferry/.test(combined)) return "transport";
  return "attraction";
}

async function fetchWikipediaSummary(
  titleOrSlug: string,
): Promise<{ summary?: string; wikiUrl?: string; imageUrl?: string }> {
  const cleanTitle = titleOrSlug.replace(/^en:/, "").trim();
  if (!cleanTitle) return {};

  const cached = wikiCache.get(cleanTitle);
  if (cached) return cached;

  const url = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(cleanTitle.replace(/\s+/g, "_"))}`;
  try {
    const res = await fetchWithTimeoutAndRetry(
      url,
      { headers: { Accept: "application/json" } },
      { timeoutMs: 1800, retries: 0 },
    );
    if (!res.ok) return {};
    const data = (await res.json()) as WikiSummaryResponse;
    const rawImg = data.originalimage?.source ?? data.thumbnail?.source;
    const safeImg =
      rawImg && rawImg.startsWith("https://upload.wikimedia.org/") ? rawImg : undefined;
    const result = {
      summary: data.extract ? neutralizePromptInjection(data.extract, 320) : undefined,
      wikiUrl: data.content_urls?.desktop?.page,
      imageUrl: safeImg,
    };
    wikiCache.set(cleanTitle, result);
    return result;
  } catch {
    return {};
  }
}

async function searchNominatim(
  query: string,
  limit: number,
  userAgent: string,
): Promise<NominatimItem[]> {
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&extratags=1&limit=${limit}&q=${encodeURIComponent(query)}`;
  const res = await nominatimLimiter.schedule(() =>
    fetchWithTimeoutAndRetry(
      url,
      {
        headers: {
          "User-Agent": userAgent,
          Accept: "application/json",
        },
      },
      { timeoutMs: 3500, retries: 1 },
    ),
  );
  if (!res.ok) {
    throw new Error(`Nominatim HTTP ${res.status}`);
  }
  return (await res.json()) as NominatimItem[];
}

function buildOverpassQuery(
  lat: number,
  lon: number,
  radiusMeters: number,
  category?: StopCategory,
  limit = 6,
): string {
  const selector =
    category === "food"
      ? `node["amenity"~"restaurant|cafe|fast_food"](around:${radiusMeters},${lat},${lon});`
      : category === "stay"
        ? `node["tourism"~"hotel|hostel|guest_house"](around:${radiusMeters},${lat},${lon});`
        : category === "nature"
          ? `node["natural"~"waterfall|peak|beach"](around:${radiusMeters},${lat},${lon});node["tourism"="viewpoint"](around:${radiusMeters},${lat},${lon});node["leisure"="park"](around:${radiusMeters},${lat},${lon});`
          : category === "culture"
            ? `node["historic"](around:${radiusMeters},${lat},${lon});node["amenity"="place_of_worship"](around:${radiusMeters},${lat},${lon});node["tourism"="museum"](around:${radiusMeters},${lat},${lon});`
            : `node["tourism"~"attraction|museum|viewpoint|monument"](around:${radiusMeters},${lat},${lon});node["historic"](around:${radiusMeters},${lat},${lon});`;

  return `[out:json][timeout:5];(${selector});out center ${limit};`;
}

async function searchOverpass(
  lat: number,
  lon: number,
  radiusKm: number,
  category: StopCategory | undefined,
  limit: number,
  userAgent: string,
): Promise<PlaceCandidate[]> {
  const radiusMeters = Math.min(50_000, Math.max(1000, Math.round(radiusKm * 1000)));
  const ql = buildOverpassQuery(lat, lon, radiusMeters, category, limit);
  const res = await fetchWithTimeoutAndRetry(
    "https://overpass-api.de/api/interpreter",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": userAgent,
      },
      body: `data=${encodeURIComponent(ql)}`,
    },
    { timeoutMs: 4500, retries: 0 },
  );

  if (!res.ok) {
    throw new Error(`Overpass HTTP ${res.status}`);
  }

  const data = (await res.json()) as OverpassResponse;
  const candidates: PlaceCandidate[] = [];

  for (const el of data.elements ?? []) {
    const elLat = el.lat ?? el.center?.lat;
    const elLon = el.lon ?? el.center?.lon;
    const rawName = el.tags?.name || el.tags?.["name:en"];
    if (elLat === undefined || elLon === undefined || !rawName) continue;

    candidates.push({
      id: `osm_${el.type ?? "node"}_${el.id ?? candidates.length}`,
      name: neutralizePromptInjection(rawName, 160),
      category: inferCategory(el.tags?.tourism ?? el.tags?.amenity, el.tags?.historic, category),
      lat: elLat,
      lon: elLon,
      address: el.tags?.["addr:street"]
        ? sanitizeExternalText(el.tags["addr:street"], 160)
        : undefined,
      source: "verified",
      provider: "overpass",
    });
    if (candidates.length >= limit) break;
  }

  return candidates;
}

export async function searchPlaces(rawInput: unknown): Promise<SearchPlacesOutput> {
  const input = SearchPlacesInputSchema.parse(rawInput);
  const env = getServerEnv();
  const cacheKey = JSON.stringify({
    q: input.query.toLowerCase(),
    near: input.nearLocation?.toLowerCase() ?? "",
    lat: input.lat?.toFixed(2) ?? "",
    lon: input.lon?.toFixed(2) ?? "",
    cat: input.category ?? "",
    r: input.radiusKm,
    l: input.limit,
  });

  const cached = placesCache.get(cacheKey);
  if (cached) {
    return { ...cached, cached: true };
  }

  const warnings: string[] = [];
  let places: PlaceCandidate[] = [];
  let disambiguationRequired = false;

  // 1) If coordinates + category are provided, try Overpass POI discovery first.
  if (input.lat !== undefined && input.lon !== undefined) {
    try {
      places = await searchOverpass(
        input.lat,
        input.lon,
        input.radiusKm,
        input.category,
        input.limit,
        env.NOMINATIM_USER_AGENT,
      );
    } catch {
      warnings.push("Overpass POI lookup timed out; falling back to Nominatim search.");
    }
  }

  // 2) Fallback / primary Nominatim search.
  if (places.length === 0) {
    const fullQuery = input.nearLocation ? `${input.query}, ${input.nearLocation}` : input.query;
    try {
      const items = await searchNominatim(fullQuery, input.limit, env.NOMINATIM_USER_AGENT);
      places = items
        .filter((item) => item.lat && item.lon)
        .map((item, idx) => {
          const display = sanitizeExternalText(item.display_name ?? item.name ?? input.query, 240);
          const shortName = sanitizeExternalText(
            item.name || display.split(",")[0] || input.query,
            160,
          );
          return {
            id: `nom_${item.place_id ?? idx}`,
            name: neutralizePromptInjection(shortName, 160),
            category: inferCategory(item.class, item.type, input.category),
            lat: Number(item.lat),
            lon: Number(item.lon),
            address: display,
            source: "verified" as const,
            provider: "nominatim",
          };
        });

      // Detect ambiguous top-level place queries (e.g. multiple cities/towns with same name).
      if (!input.nearLocation && !input.category && places.length > 1) {
        const distinctRegions = new Set(
          places.map((p) => (p.address ?? "").split(",").slice(1, 3).join(",").trim()),
        );
        if (distinctRegions.size > 1) {
          disambiguationRequired = true;
        }
      }
    } catch {
      warnings.push("Place geocoding service (Nominatim) is currently unavailable.");
    }
  }

  // 3) Enrich top 2 results with Wikipedia descriptions in parallel to keep latency low.
  if (places.length > 0) {
    const enriched = await Promise.all(
      places.slice(0, 2).map(async (place) => {
        const wiki = await fetchWikipediaSummary(place.name);
        return {
          ...place,
          summary: wiki.summary ?? place.summary,
          wikiUrl: wiki.wikiUrl ?? place.wikiUrl,
          imageUrl: wiki.imageUrl ?? place.imageUrl,
        };
      }),
    );
    places = [...enriched, ...places.slice(2)];
  }

  const output: SearchPlacesOutput = {
    places,
    disambiguationRequired,
    warning: warnings.length > 0 ? warnings.join(" ") : undefined,
  };

  if (places.length > 0) {
    placesCache.set(cacheKey, output);
  }

  return output;
}

export function clearPlacesCache(): void {
  placesCache.clear();
  wikiCache.clear();
}
