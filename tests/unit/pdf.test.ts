import { describe, expect, it } from "vitest";
import { buildTripPdfDocument } from "@/lib/export/tripPdf";
import { createEmptyTripState } from "@/lib/state/defaults";
import { calculateBudget } from "@/lib/tools/budget";

describe("PDF trip exporter", () => {
  it("generates a valid PDF document for an empty trip", () => {
    const doc = buildTripPdfDocument(createEmptyTripState("pdf-empty"));
    const bytes = doc.output("arraybuffer");
    expect(bytes.byteLength).toBeGreaterThan(500);
  });

  it("generates a multi-section PDF with map, itinerary, and budget", () => {
    const trip = createEmptyTripState("pdf-full");
    trip.origin = { name: "Vadodara", lat: 22.3072, lon: 73.1812, verified: true };
    trip.destination = { name: "Ahmedabad", lat: 23.0225, lon: 72.5714, verified: true };
    trip.durationDays = 1;
    trip.travellers = { count: 2 };
    trip.budgetPerPerson = 2500;
    trip.transport = "car";
    trip.route = {
      legs: [{ fromName: "Vadodara", toName: "Ahmedabad", distanceKm: 112, durationMinutes: 110 }],
      totalDistanceKm: 112,
      totalDurationMinutes: 110,
      source: "osrm",
      geometry: [
        [22.3072, 73.1812],
        [23.0225, 72.5714],
      ],
    };
    trip.itinerary = [
      {
        day: 1,
        title: "Day 1",
        stops: [
          {
            id: "s1",
            name: "Sabarmati Ashram",
            category: "culture",
            lat: 23.0607,
            lon: 72.5809,
            timeSlot: "10:00 - 11:30",
            durationMinutes: 90,
            estimatedCostPerPerson: 0,
            description: "Mahatma Gandhi's former residence on the Sabarmati River.",
            source: "verified",
          },
        ],
      },
    ];
    trip.budgetBreakdown = calculateBudget({
      durationDays: 1,
      travellersCount: 2,
      budgetPerPerson: 2500,
      transport: "car",
      totalDistanceKm: 112,
      pace: "moderate",
      stopCostsPerPerson: [0],
    }).breakdown;

    const doc = buildTripPdfDocument(trip);
    const bytes = doc.output("arraybuffer");
    expect(bytes.byteLength).toBeGreaterThan(1500);
  });
});
