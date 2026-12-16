import { getServerEnv } from "@/lib/config/env";
import { GetRouteInputSchema, type GetRouteOutput } from "@/lib/types/tools";
import type { RouteLeg } from "@/lib/types/trip";
import { LruTtlCache } from "./cache";
import { fetchWithTimeoutAndRetry } from "./rateLimit";

const routeCache = new LruTtlCache<GetRouteOutput>(150, 30 * 60 * 1000);

const MODE_SPEED_KMH: Record<"driving" | "walking" | "cycling", number> = {
  driving: 45,
  cycling: 15,
  walking: 4.5,
};

/**
 * Great-circle Haversine distance in kilometers.
 */
export function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function buildHaversineRoute(
  waypoints: Array<{ name: string; lat: number; lon: number }>,
  mode: "driving" | "walking" | "cycling",
  warning?: string,
): GetRouteOutput {
  const legs: RouteLeg[] = [];
  let totalDistanceKm = 0;
  let totalDurationMinutes = 0;

  // Apply a 1.28x road-winding factor so straight-line estimates stay realistic.
  const windingFactor = mode === "walking" ? 1.15 : 1.28;
  const speed = MODE_SPEED_KMH[mode];

  for (let i = 0; i < waypoints.length - 1; i++) {
    const from = waypoints[i];
    const to = waypoints[i + 1];
    const straightKm = haversineDistanceKm(from.lat, from.lon, to.lat, to.lon);
    const distanceKm = Math.round(straightKm * windingFactor * 10) / 10;
    const durationMinutes = Math.max(1, Math.round((distanceKm / speed) * 60));
    legs.push({
      fromName: from.name,
      toName: to.name,
      distanceKm,
      durationMinutes,
    });
    totalDistanceKm += distanceKm;
    totalDurationMinutes += durationMinutes;
  }

  return {
    legs,
    totalDistanceKm: Math.round(totalDistanceKm * 10) / 10,
    totalDurationMinutes,
    source: "haversine_estimate",
    geometry: waypoints.map((w) => [w.lat, w.lon]),
    warning: warning ?? "Live routing unavailable; distances and durations are Haversine estimates.",
  };
}

interface OsrmResponse {
  code?: string;
  routes?: Array<{
    distance?: number;
    duration?: number;
    legs?: Array<{ distance?: number; duration?: number }>;
    geometry?: {
      coordinates?: Array<[number, number]>;
    };
  }>;
}

export async function getRoute(rawInput: unknown): Promise<GetRouteOutput> {
  const input = GetRouteInputSchema.parse(rawInput);
  const { waypoints, mode } = input;

  const cacheKey = `${mode}:${waypoints.map((w) => `${w.lat.toFixed(4)},${w.lon.toFixed(4)}`).join(";")}`;
  const cached = routeCache.get(cacheKey);
  if (cached) {
    return { ...cached, cached: true };
  }

  const env = getServerEnv();
  const osrmProfile = mode === "cycling" ? "bike" : mode === "walking" ? "foot" : "driving";
  const coords = waypoints.map((w) => `${w.lon},${w.lat}`).join(";");
  const url = `${env.OSRM_BASE_URL.replace(/\/$/, "")}/route/v1/${osrmProfile}/${coords}?overview=simplified&geometries=geojson&steps=false`;

  try {
    const res = await fetchWithTimeoutAndRetry(url, {}, { timeoutMs: 3500, retries: 1 });
    if (!res.ok) {
      const fallback = buildHaversineRoute(
        waypoints,
        mode,
        `OSRM returned ${res.status}; showing Haversine estimate.`,
      );
      return fallback;
    }

    const data = (await res.json()) as OsrmResponse;
    const route = data.routes?.[0];
    if (data.code !== "Ok" || !route) {
      return buildHaversineRoute(
        waypoints,
        mode,
        "OSRM could not find a road route; showing Haversine estimate.",
      );
    }

    const legs: RouteLeg[] = (route.legs ?? []).map((leg, idx) => ({
      fromName: waypoints[idx]?.name ?? `Stop ${idx + 1}`,
      toName: waypoints[idx + 1]?.name ?? `Stop ${idx + 2}`,
      distanceKm: Math.round(((leg.distance ?? 0) / 1000) * 10) / 10,
      durationMinutes: Math.max(1, Math.round((leg.duration ?? 0) / 60)),
    }));

    const geometry: [number, number][] | undefined = route.geometry?.coordinates?.map(([lon, lat]) => [
      lat,
      lon,
    ]);

    const result: GetRouteOutput = {
      legs,
      totalDistanceKm: Math.round(((route.distance ?? 0) / 1000) * 10) / 10,
      totalDurationMinutes: Math.max(1, Math.round((route.duration ?? 0) / 60)),
      source: "osrm",
      geometry,
    };

    routeCache.set(cacheKey, result);
    return result;
  } catch {
    return buildHaversineRoute(waypoints, mode);
  }
}

export function clearRouteCache(): void {
  routeCache.clear();
}
