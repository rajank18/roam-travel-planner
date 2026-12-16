import { describe, expect, it } from "vitest";
import { getServerEnv, hasAnyLlmKey } from "@/lib/config/env";
import { createEmptyTripState } from "@/lib/state/defaults";
import { AgentRequestSchema } from "@/lib/types/api";
import {
  CalculateBudgetInputSchema,
  GetRouteInputSchema,
  SearchPlacesInputSchema,
  UpdateItineraryInputSchema,
  UpdateTripStateInputSchema,
} from "@/lib/types/tools";
import { TRIP_SCHEMA_VERSION, TripStateSchema } from "@/lib/types/trip";

describe("server env validation", () => {
  it("parses valid defaults when optional keys are omitted", () => {
    const env = getServerEnv({ NODE_ENV: "test" });
    expect(env.LLM_PRIMARY_PROVIDER).toBe("gemini");
    expect(env.LLM_FALLBACK_PROVIDER).toBe("groq");
    expect(env.RATE_LIMIT_MAX_REQUESTS).toBe(20);
    expect(hasAnyLlmKey(env)).toBe(false);
  });

  it("detects configured LLM keys without exposing them", () => {
    const env = getServerEnv({ NODE_ENV: "test", GROQ_API_KEY: "gsk_test_123" });
    expect(hasAnyLlmKey(env)).toBe(true);
  });

  it("throws on invalid provider name or invalid URL", () => {
    expect(() =>
      getServerEnv({ NODE_ENV: "test", LLM_PRIMARY_PROVIDER: "unknown" }),
    ).toThrow(/Invalid server environment configuration/);

    expect(() =>
      getServerEnv({ NODE_ENV: "test", OSRM_BASE_URL: "not-a-url" }),
    ).toThrow(/Invalid server environment configuration/);
  });
});

describe("TripState and API schemas", () => {
  it("validates a default empty TripState", () => {
    const trip = createEmptyTripState("trip-123");
    const parsed = TripStateSchema.parse(trip);
    expect(parsed.schemaVersion).toBe(TRIP_SCHEMA_VERSION);
    expect(parsed.currency).toBe("INR");
    expect(parsed.itinerary).toEqual([]);
  });

  it("rejects out-of-range coordinates on ItineraryStop", () => {
    const trip = createEmptyTripState("trip-bad-coords");
    const badTrip = {
      ...trip,
      itinerary: [
        {
          day: 1,
          title: "Day 1",
          stops: [
            {
              id: "s1",
              name: "Invalid Place",
              category: "attraction",
              lat: 120,
              lon: 77.5,
              timeSlot: "09:00 - 10:00",
              durationMinutes: 60,
              estimatedCostPerPerson: 0,
              description: "Test",
              source: "verified",
            },
          ],
        },
      ],
    };
    expect(() => TripStateSchema.parse(badTrip)).toThrow();
  });

  it("enforces message length and history bounds on AgentRequestSchema", () => {
    const trip = createEmptyTripState("trip-req");
    expect(
      AgentRequestSchema.safeParse({
        requestId: "req-1",
        message: "   ",
        tripState: trip,
      }).success,
    ).toBe(false);

    expect(
      AgentRequestSchema.safeParse({
        requestId: "req-2",
        message: "a".repeat(1001),
        tripState: trip,
      }).success,
    ).toBe(false);

    expect(
      AgentRequestSchema.safeParse({
        requestId: "req-3",
        message: "Plan a 2-day trip to Hampi",
        tripState: trip,
        history: [],
      }).success,
    ).toBe(true);
  });
});

describe("Tool schemas", () => {
  it("validates searchPlaces defaults", () => {
    const parsed = SearchPlacesInputSchema.parse({ query: "Hampi temples" });
    expect(parsed.radiusKm).toBe(25);
    expect(parsed.limit).toBe(6);
  });

  it("requires at least 2 waypoints for getRoute", () => {
    expect(
      GetRouteInputSchema.safeParse({
        waypoints: [{ name: "Bengaluru", lat: 12.97, lon: 77.59 }],
      }).success,
    ).toBe(false);
  });

  it("validates calculateBudget, updateItinerary, and updateTripState", () => {
    expect(
      CalculateBudgetInputSchema.parse({ durationDays: 2, travellersCount: 2 }).transport,
    ).toBe("train");

    expect(
      UpdateItineraryInputSchema.parse({ operation: "trim_days", daysCount: 1 }).daysCount,
    ).toBe(1);

    expect(
      UpdateTripStateInputSchema.parse({ budgetPerPerson: 2000 }).budgetPerPerson,
    ).toBe(2000);
  });
});
