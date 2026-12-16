import { TRIP_SCHEMA_VERSION, type TripState } from "@/lib/types/trip";

export function createEmptyTripState(id?: string, lastUpdated?: string): TripState {
  const tripId =
    id ??
    (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `trip-${Date.now()}`);

  return {
    schemaVersion: TRIP_SCHEMA_VERSION,
    id: tripId,
    origin: null,
    destination: null,
    durationDays: null,
    travellers: null,
    budgetPerPerson: null,
    currency: "INR",
    transport: null,
    interests: [],
    preferences: {
      notes: [],
    },
    itinerary: [],
    budgetBreakdown: null,
    route: null,
    lastDiff: [],
    lastUpdated: lastUpdated ?? new Date().toISOString(),
  };
}
