import { beforeEach, describe, expect, it } from "vitest";
import { createEmptyTripState } from "@/lib/state/defaults";
import {
  decodeTripSharePayload,
  deleteTripFromStorage,
  encodeTripSharePayload,
  loadSavedTrips,
  migrateStoredTrips,
  saveTripToStorage,
  TRIPS_STORAGE_KEY,
} from "@/lib/state/storage";

beforeEach(() => {
  window.localStorage.clear();
});

describe("storage migration, persistence, and share URLs", () => {
  it("migrates legacy unversioned array trips and drops corrupted items", () => {
    const legacy = [
      { id: "legacy-1", destination: { name: "Hampi", verified: true }, durationDays: 2 },
      { bad: "corrupt-entry" },
    ];
    const migrated = migrateStoredTrips(legacy);
    expect(migrated).toHaveLength(1);
    expect(migrated[0].id).toBe("legacy-1");
    expect(migrated[0].schemaVersion).toBe(1);
  });

  it("handles corrupted JSON in localStorage safely", () => {
    window.localStorage.setItem(TRIPS_STORAGE_KEY, "{not-valid-json");
    expect(loadSavedTrips()).toEqual([]);
  });

  it("saves, loads, and deletes trips in localStorage", () => {
    const trip = createEmptyTripState("save-1");
    trip.title = "Hampi Weekend";
    expect(saveTripToStorage(trip).ok).toBe(true);
    expect(loadSavedTrips()).toHaveLength(1);
    expect(loadSavedTrips()[0].title).toBe("Hampi Weekend");

    const afterDelete = deleteTripFromStorage("save-1");
    expect(afterDelete).toHaveLength(0);
  });

  it("round-trips a non-PII trip summary via share payload and rejects invalid strings", () => {
    const trip = createEmptyTripState("share-1");
    trip.title = "Jaipur Day Walk";
    trip.durationDays = 1;
    trip.budgetPerPerson = 2000;

    const encoded = encodeTripSharePayload(trip);
    const decoded = decodeTripSharePayload(encoded);
    expect(decoded).not.toBeNull();
    expect(decoded?.title).toBe("Jaipur Day Walk");
    expect(decoded?.budgetPerPerson).toBe(2000);
    expect(decodeTripSharePayload("invalid!!!")).toBeNull();
  });
});
