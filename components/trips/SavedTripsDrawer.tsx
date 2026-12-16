"use client";

import { Trash2, X } from "lucide-react";
import { useEffect } from "react";
import type { TripState } from "@/lib/types/trip";

export function SavedTripsDrawer({
  isOpen,
  trips,
  activeTripId,
  onClose,
  onSelectTrip,
  onDeleteTrip,
}: {
  isOpen: boolean;
  trips: TripState[];
  activeTripId: string;
  onClose: () => void;
  onSelectTrip: (trip: TripState) => void;
  onDeleteTrip: (tripId: string) => void;
}) {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-stone-950/30 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Saved trips"
    >
      <div className="flex h-full w-full max-w-sm flex-col border-l border-stone-200 bg-stone-50 p-5 shadow-xl dark:border-stone-800 dark:bg-stone-950">
        <div className="mb-4 flex items-center justify-between border-b border-stone-200 pb-3 dark:border-stone-800">
          <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
            Saved Trips ({trips.length})
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close saved trips"
            className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-200/60 dark:hover:bg-stone-800"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {trips.length === 0 ? (
          <p className="text-xs text-stone-500 dark:text-stone-400">
            No saved trips yet. Click Save after planning a trip to keep it across reloads.
          </p>
        ) : (
          <ul className="space-y-2 overflow-y-auto">
            {trips.map((trip) => {
              const isActive = trip.id === activeTripId;
              return (
                <li
                  key={trip.id}
                  className={`flex items-center justify-between gap-2 rounded-xl border p-3 ${
                    isActive
                      ? "border-teal-600/40 bg-white dark:bg-stone-900"
                      : "border-stone-200 bg-white/60 dark:border-stone-800 dark:bg-stone-900/40"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectTrip(trip);
                      onClose();
                    }}
                    className="min-w-0 flex-1 text-left"
                  >
                    <p className="truncate text-sm font-medium text-stone-900 dark:text-stone-100">
                      {trip.title ||
                        (trip.destination ? `Trip to ${trip.destination.name}` : "Untitled Trip")}
                    </p>
                    <p className="mt-0.5 text-[11px] text-stone-500 dark:text-stone-400">
                      {trip.durationDays ? `${trip.durationDays}d` : "Draft"} ·{" "}
                      {trip.itinerary.reduce((s, d) => s + d.stops.length, 0)} stops
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteTrip(trip.id)}
                    aria-label={`Delete ${trip.title || trip.destination?.name || "trip"}`}
                    className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-rose-600 dark:hover:bg-stone-800"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
