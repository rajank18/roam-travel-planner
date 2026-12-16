import { describe, expect, it } from "vitest";
import { createEmptyTripState } from "@/lib/state/defaults";
import { applyItineraryPatch, applyTripStatePatch } from "@/lib/state/tripReducer";
import type { ItineraryStop } from "@/lib/types/trip";

const makeStop = (id: string, name: string): ItineraryStop => ({
  id,
  name,
  category: "attraction",
  lat: 15.335,
  lon: 76.46,
  timeSlot: "09:00 - 11:00",
  durationMinutes: 120,
  estimatedCostPerPerson: 100,
  description: `Visit ${name}`,
  source: "verified",
  sourceProvider: "nominatim",
});

describe("tripReducer patch operations", () => {
  it("adds, removes, and preserves unrelated stops", () => {
    const initial = createEmptyTripState("t1");
    const s1 = makeStop("s1", "Virupaksha Temple");
    const s2 = makeStop("s2", "Vittala Temple");
    const s3 = makeStop("s3", "Matanga Hill");

    let state = applyItineraryPatch(initial, { operation: "add_stop", day: 1, stop: s1 }).nextState;
    state = applyItineraryPatch(state, { operation: "add_stop", day: 1, stop: s2 }).nextState;
    state = applyItineraryPatch(state, { operation: "add_stop", day: 2, stop: s3 }).nextState;

    const removed = applyItineraryPatch(state, { operation: "remove_stop", stopId: "s2" });
    expect(removed.result.applied).toBe(true);
    expect(removed.nextState.itinerary[0].stops.map((s) => s.id)).toEqual(["s1"]);
    expect(removed.nextState.itinerary[1].stops.map((s) => s.id)).toEqual(["s3"]);
  });

  it("trims days when user says 'make it 1 day' while keeping Day 1 intact", () => {
    const initial = createEmptyTripState("t2");
    let state = applyItineraryPatch(initial, {
      operation: "add_stop",
      day: 1,
      stop: makeStop("s1", "Day 1 Stop"),
    }).nextState;
    state = applyItineraryPatch(state, {
      operation: "add_stop",
      day: 2,
      stop: makeStop("s2", "Day 2 Stop"),
    }).nextState;

    const trimmed = applyItineraryPatch(state, { operation: "trim_days", daysCount: 1 });
    expect(trimmed.nextState.itinerary).toHaveLength(1);
    expect(trimmed.nextState.durationDays).toBe(1);
    expect(trimmed.nextState.itinerary[0].stops[0].name).toBe("Day 1 Stop");
  });

  it("moves and reorders stops deterministically", () => {
    const initial = createEmptyTripState("t3");
    let state = applyItineraryPatch(initial, {
      operation: "add_stop",
      day: 1,
      stop: makeStop("a", "A"),
    }).nextState;
    state = applyItineraryPatch(state, {
      operation: "add_stop",
      day: 1,
      stop: makeStop("b", "B"),
    }).nextState;

    state = applyItineraryPatch(state, {
      operation: "reorder_day",
      day: 1,
      orderedStopIds: ["b", "a"],
    }).nextState;
    expect(state.itinerary[0].stops.map((s) => s.id)).toEqual(["b", "a"]);

    state = applyItineraryPatch(state, {
      operation: "move_stop",
      stopId: "a",
      targetDay: 2,
    }).nextState;
    expect(state.itinerary[0].stops.map((s) => s.id)).toEqual(["b"]);
    expect(state.itinerary[1].stops.map((s) => s.id)).toEqual(["a"]);
  });

  it("detects maxTravelHours conflict when updating trip state", () => {
    const initial = createEmptyTripState("t4");
    initial.route = {
      legs: [{ fromName: "A", toName: "B", distanceKm: 500, durationMinutes: 600 }],
      totalDistanceKm: 500,
      totalDurationMinutes: 600,
      source: "osrm",
    };

    const patched = applyTripStatePatch(initial, {
      preferences: { maxTravelHours: 4, notes: [] },
    });
    expect(patched.result.conflicts).toHaveLength(1);
    expect(patched.result.conflicts[0]).toContain("exceeds your 4h limit");
  });
});
