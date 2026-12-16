import { z } from "zod";
import { createEmptyTripState } from "@/lib/state/defaults";
import {
  BudgetBreakdownSchema,
  ItineraryDaySchema,
  PlaceRefSchema,
  RouteSummarySchema,
  TRIP_SCHEMA_VERSION,
  TransportModeSchema,
  TravellersSchema,
  type TripState,
  TripStateSchema,
} from "@/lib/types/trip";

export const TRIPS_STORAGE_KEY = "roam_trips_v1";
export const ACTIVE_TRIP_ID_KEY = "roam_active_trip_id_v1";

const StoredTripsEnvelopeSchema = z.object({
  version: z.literal(TRIP_SCHEMA_VERSION),
  trips: z.array(TripStateSchema),
});

const ShareTripSummarySchema = z.object({
  v: z.literal(TRIP_SCHEMA_VERSION),
  title: z.string().max(160).optional(),
  origin: PlaceRefSchema.nullable(),
  destination: PlaceRefSchema.nullable(),
  durationDays: z.number().int().min(1).max(30).nullable(),
  travellers: TravellersSchema.nullable(),
  budgetPerPerson: z.number().min(0).max(10_000_000).nullable(),
  transport: TransportModeSchema.nullable(),
  itinerary: z.array(ItineraryDaySchema).max(30),
  budgetBreakdown: BudgetBreakdownSchema.nullable(),
  route: RouteSummarySchema.nullable(),
});

/**
 * Migrates raw/legacy or partially corrupted localStorage data into valid v1 TripState[].
 */
export function migrateStoredTrips(raw: unknown): TripState[] {
  if (!raw || typeof raw !== "object") {
    return [];
  }

  const strict = StoredTripsEnvelopeSchema.safeParse(raw);
  if (strict.success) {
    return strict.data.trips;
  }

  // Attempt recovery from legacy array or `{ trips: [...] }` without schemaVersion.
  const candidateList: unknown[] = Array.isArray(raw)
    ? raw
    : Array.isArray((raw as { trips?: unknown[] }).trips)
      ? ((raw as { trips: unknown[] }).trips ?? [])
      : [];

  const recovered: TripState[] = [];
  for (const item of candidateList) {
    if (!item || typeof item !== "object") continue;
    const rawId = (item as { id?: unknown }).id;
    if (typeof rawId !== "string" || rawId.trim().length === 0) continue;
    const base = createEmptyTripState(rawId);
    const merged = {
      ...base,
      ...(item as Record<string, unknown>),
      schemaVersion: TRIP_SCHEMA_VERSION,
      currency: "INR",
    };
    const parsed = TripStateSchema.safeParse(merged);
    if (parsed.success) {
      recovered.push(parsed.data);
    }
  }

  return recovered;
}

export function loadSavedTrips(): TripState[] {
  if (typeof window === "undefined") return [];
  try {
    const rawText = window.localStorage.getItem(TRIPS_STORAGE_KEY);
    if (!rawText) return [];
    const parsedJson: unknown = JSON.parse(rawText);
    return migrateStoredTrips(parsedJson);
  } catch {
    return [];
  }
}

export function saveTripToStorage(trip: TripState): { ok: boolean; error?: string } {
  if (typeof window === "undefined") return { ok: false, error: "Storage unavailable" };
  try {
    const existing = loadSavedTrips();
    const idx = existing.findIndex((t) => t.id === trip.id);
    const updated = [...existing];
    if (idx >= 0) {
      updated[idx] = trip;
    } else {
      updated.unshift(trip);
    }
    const envelope = {
      version: TRIP_SCHEMA_VERSION,
      trips: updated.slice(0, 25),
    };
    window.localStorage.setItem(TRIPS_STORAGE_KEY, JSON.stringify(envelope));
    window.localStorage.setItem(ACTIVE_TRIP_ID_KEY, trip.id);
    return { ok: true };
  } catch (err) {
    const isQuota =
      err instanceof DOMException &&
      (err.name === "QuotaExceededError" || err.code === 22);
    return {
      ok: false,
      error: isQuota
        ? "Browser storage quota exceeded. Delete an older saved trip to free space."
        : "Failed to save trip to local storage.",
    };
  }
}

export function deleteTripFromStorage(tripId: string): TripState[] {
  if (typeof window === "undefined") return [];
  const next = loadSavedTrips().filter((t) => t.id !== tripId);
  try {
    window.localStorage.setItem(
      TRIPS_STORAGE_KEY,
      JSON.stringify({ version: TRIP_SCHEMA_VERSION, trips: next }),
    );
  } catch {
    // Ignore storage error on delete.
  }
  return next;
}

export function loadActiveTrip(): TripState {
  const saved = loadSavedTrips();
  if (saved.length === 0) {
    return createEmptyTripState();
  }
  if (typeof window !== "undefined") {
    const activeId = window.localStorage.getItem(ACTIVE_TRIP_ID_KEY);
    const matched = saved.find((t) => t.id === activeId);
    if (matched) return matched;
  }
  return saved[0];
}

export function subscribeToTripStorageChanges(
  tripId: string,
  onExternalUpdate: (updatedTrip: TripState) => void,
): () => void {
  if (typeof window === "undefined") return () => undefined;

  const handler = (event: StorageEvent) => {
    if (event.key !== TRIPS_STORAGE_KEY || !event.newValue) return;
    try {
      const parsed: unknown = JSON.parse(event.newValue);
      const trips = migrateStoredTrips(parsed);
      const match = trips.find((t) => t.id === tripId);
      if (match) {
        onExternalUpdate(match);
      }
    } catch {
      // Ignore malformed cross-tab payload.
    }
  };

  window.addEventListener("storage", handler);
  return () => window.removeEventListener("storage", handler);
}

/**
 * Encodes only a non-PII trip summary into a URL-safe base64url string.
 */
export function encodeTripSharePayload(trip: TripState): string {
  const summary = {
    v: TRIP_SCHEMA_VERSION,
    title: trip.title,
    origin: trip.origin,
    destination: trip.destination,
    durationDays: trip.durationDays,
    travellers: trip.travellers,
    budgetPerPerson: trip.budgetPerPerson,
    transport: trip.transport,
    itinerary: trip.itinerary,
    budgetBreakdown: trip.budgetBreakdown,
    route: trip.route
      ? {
          ...trip.route,
          // Omit dense polyline geometry from share links to keep URLs compact.
          geometry: undefined,
        }
      : null,
  };
  const json = JSON.stringify(summary);
  const bytes = new TextEncoder().encode(json);
  let binary = "";
  for (const b of bytes) {
    binary += String.fromCharCode(b);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodeTripSharePayload(encoded: string): TripState | null {
  try {
    const padded = encoded.replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const json = new TextDecoder().decode(bytes);
    const raw: unknown = JSON.parse(json);
    const parsed = ShareTripSummarySchema.safeParse(raw);
    if (!parsed.success) return null;

    const base = createEmptyTripState();
    return {
      ...base,
      title: parsed.data.title,
      origin: parsed.data.origin,
      destination: parsed.data.destination,
      durationDays: parsed.data.durationDays,
      travellers: parsed.data.travellers,
      budgetPerPerson: parsed.data.budgetPerPerson,
      transport: parsed.data.transport,
      itinerary: parsed.data.itinerary,
      budgetBreakdown: parsed.data.budgetBreakdown,
      route: parsed.data.route,
    };
  } catch {
    return null;
  }
}
