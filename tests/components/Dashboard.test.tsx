import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BudgetPanel } from "@/components/dashboard/BudgetPanel";
import { ItineraryTimeline } from "@/components/dashboard/ItineraryTimeline";
import { MapPanel } from "@/components/dashboard/MapPanel";
import { createEmptyTripState } from "@/lib/state/defaults";
import { calculateBudget } from "@/lib/tools/budget";

describe("Dashboard components", () => {
  it("renders ItineraryTimeline with What Changed banner and remove action", () => {
    const trip = createEmptyTripState("dash-1");
    trip.lastDiff = [{ field: "day_1", action: "added", summary: 'Added "Hampi Bazaar" to Day 1.' }];
    trip.itinerary = [
      {
        day: 1,
        title: "Heritage Core",
        stops: [
          {
            id: "s1",
            name: "Hampi Bazaar",
            category: "culture",
            lat: 15.335,
            lon: 76.46,
            timeSlot: "09:00 - 10:30",
            durationMinutes: 90,
            estimatedCostPerPerson: 0,
            description: "Historic market street.",
            source: "verified",
            sourceProvider: "nominatim",
          },
        ],
      },
    ];

    const onRemove = vi.fn();
    render(<ItineraryTimeline trip={trip} isUpdating={false} onRemoveStop={onRemove} />);

    expect(screen.getByText(/What changed/i)).toBeInTheDocument();
    expect(screen.getByText(/Verified · nominatim/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Remove Hampi Bazaar/i }));
    expect(onRemove).toHaveBeenCalledWith(1, "s1");
  });

  it("renders BudgetPanel over-budget conflict alert deterministically", () => {
    const trip = createEmptyTripState("dash-2");
    trip.budgetPerPerson = 500;
    trip.travellers = { count: 4 };
    trip.budgetBreakdown = calculateBudget({
      durationDays: 2,
      travellersCount: 4,
      budgetPerPerson: 500,
      transport: "train",
      totalDistanceKm: 200,
      pace: "moderate",
      stopCostsPerPerson: [],
    }).breakdown;

    render(<BudgetPanel trip={trip} />);
    expect(screen.getByRole("status")).toHaveTextContent(/Over target budget/i);
    expect(screen.getByText(/10% Contingency buffer/i)).toBeInTheDocument();
  });

  it("renders MapPanel empty state and verified markers fallback when route is pending", () => {
    const emptyTrip = createEmptyTripState("dash-3");
    const { rerender } = render(<MapPanel trip={emptyTrip} />);
    expect(screen.getByText(/No map pins yet/i)).toBeInTheDocument();

    const withDest = {
      ...emptyTrip,
      destination: { name: "Hampi", lat: 15.335, lon: 76.46, verified: true },
    };
    rerender(<MapPanel trip={withDest} />);
    expect(screen.getByText(/Showing 1 verified marker \(route pending\)/i)).toBeInTheDocument();
  });
});
