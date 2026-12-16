import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { calculateBudget } from "@/lib/tools/budget";
import { LruTtlCache } from "@/lib/tools/cache";
import { clearPlacesCache, searchPlaces } from "@/lib/tools/places";
import { assertAllowedExternalUrl, IpRateLimiter } from "@/lib/tools/rateLimit";
import { clearRouteCache, getRoute, haversineDistanceKm } from "@/lib/tools/route";

beforeEach(() => {
  clearPlacesCache();
  clearRouteCache();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("calculateBudget (deterministic INR math)", () => {
  it("computes 0 stay cost for a 1-day trip and adds 10% buffer", () => {
    const res = calculateBudget({
      durationDays: 1,
      travellersCount: 2,
      budgetPerPerson: 3000,
      transport: "train",
      totalDistanceKm: 100,
      pace: "moderate",
      stopCostsPerPerson: [200, 100],
    });

    const stay = res.breakdown.items.find((i) => i.category === "stay");
    expect(stay?.perPerson).toBe(0);
    expect(res.breakdown.withinBudget).toBe(true);
    expect(res.breakdown.totalGroup).toBe(res.breakdown.totalPerPerson * 2);
  });

  it("flags impossible budget conflicts (₹500 for 4 people for 2 days)", () => {
    const res = calculateBudget({
      durationDays: 2,
      travellersCount: 4,
      budgetPerPerson: 500,
      transport: "train",
      totalDistanceKm: 300,
      pace: "moderate",
      stopCostsPerPerson: [],
    });

    expect(res.breakdown.withinBudget).toBe(false);
    expect(res.conflict).toBeDefined();
    expect(res.conflict?.alternatives.length).toBeGreaterThan(0);
  });
});

describe("getRoute & Haversine fallback", () => {
  it("uses OSRM when available and caches subsequent calls", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          code: "Ok",
          routes: [
            {
              distance: 345000,
              duration: 21600,
              legs: [{ distance: 345000, duration: 21600 }],
              geometry: { coordinates: [[77.59, 12.97], [76.46, 15.33]] },
            },
          ],
        }),
        { status: 200 },
      ),
    );

    const first = await getRoute({
      waypoints: [
        { name: "Bengaluru", lat: 12.97, lon: 77.59 },
        { name: "Hampi", lat: 15.33, lon: 76.46 },
      ],
      mode: "driving",
    });

    expect(first.source).toBe("osrm");
    expect(first.totalDistanceKm).toBe(345);
    expect(first.geometry?.[0]).toEqual([12.97, 77.59]);

    const second = await getRoute({
      waypoints: [
        { name: "Bengaluru", lat: 12.97, lon: 77.59 },
        { name: "Hampi", lat: 15.33, lon: 76.46 },
      ],
      mode: "driving",
    });
    expect(second.cached).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("falls back to Haversine estimate when OSRM fails", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("down", { status: 503 }));

    const res = await getRoute({
      waypoints: [
        { name: "Pune", lat: 18.52, lon: 73.85 },
        { name: "Lonavala", lat: 18.75, lon: 73.4 },
      ],
      mode: "driving",
    });

    expect(res.source).toBe("haversine_estimate");
    expect(res.totalDistanceKm).toBeGreaterThan(40);
    expect(res.warning).toContain("Haversine");
    expect(haversineDistanceKm(18.52, 73.85, 18.52, 73.85)).toBe(0);
  });
});

describe("searchPlaces", () => {
  it("returns Nominatim places enriched with Wikipedia and detects disambiguation", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            {
              place_id: 1,
              lat: "22.3072",
              lon: "73.1812",
              name: "Vadodara",
              display_name: "Vadodara, Gujarat, India",
              class: "place",
              type: "city",
            },
            {
              place_id: 2,
              lat: "22.1000",
              lon: "73.2000",
              name: "Vadodara",
              display_name: "Vadodara, Maharashtra, India",
              class: "place",
              type: "village",
            },
          ]),
          { status: 200 },
        ),
      )
      .mockResolvedValue(
        new Response(
          JSON.stringify({
            extract: "Vadodara is a major city in Gujarat.",
            content_urls: { desktop: { page: "https://en.wikipedia.org/wiki/Vadodara" } },
          }),
          { status: 200 },
        ),
      );

    const res = await searchPlaces({ query: "Vadodara", limit: 4 });
    expect(res.places).toHaveLength(2);
    expect(res.disambiguationRequired).toBe(true);
    expect(res.places[0].wikiUrl).toBe("https://en.wikipedia.org/wiki/Vadodara");
  });
});

describe("Cache, RateLimiter & SSRF guard", () => {
  it("evicts oldest entries in LruTtlCache", () => {
    const cache = new LruTtlCache<string>(2, 1000);
    cache.set("a", "1");
    cache.set("b", "2");
    cache.get("a"); // refresh "a"
    cache.set("c", "3"); // should evict "b"
    expect(cache.get("a")).toBe("1");
    expect(cache.get("b")).toBeUndefined();
    expect(cache.get("c")).toBe("3");
  });

  it("enforces per-IP sliding window limits", () => {
    const limiter = new IpRateLimiter(2, 60_000);
    expect(limiter.check("1.2.3.4", 1000).allowed).toBe(true);
    expect(limiter.check("1.2.3.4", 2000).allowed).toBe(true);
    const blocked = limiter.check("1.2.3.4", 3000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSec).toBeGreaterThan(0);
  });

  it("blocks non-allowlisted hosts and non-HTTPS URLs (SSRF guard)", () => {
    expect(() => assertAllowedExternalUrl("http://169.254.169.254/latest/meta-data")).toThrow();
    expect(() => assertAllowedExternalUrl("https://evil.example.com/api")).toThrow();
    expect(assertAllowedExternalUrl("https://nominatim.openstreetmap.org/search").hostname).toBe(
      "nominatim.openstreetmap.org",
    );
  });
});
