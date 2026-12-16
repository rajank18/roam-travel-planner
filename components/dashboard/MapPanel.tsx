"use client";

import dynamic from "next/dynamic";
import { SourceBadge } from "@/components/ui/SourceBadge";
import type { TripState } from "@/lib/types/trip";
import type { MapMarkerPoint } from "./LeafletMap";

const LeafletMap = dynamic(() => import("./LeafletMap").then((m) => m.LeafletMap), {
  ssr: false,
  loading: () => (
    <div
      className="flex h-[360px] w-full animate-pulse items-center justify-center rounded-xl bg-stone-200/70 text-xs text-stone-500 dark:bg-stone-900"
      aria-busy="true"
    >
      Loading map...
    </div>
  ),
});

export function collectMapMarkers(trip: TripState): MapMarkerPoint[] {
  const markers: MapMarkerPoint[] = [];
  if (trip.origin?.lat !== undefined && trip.origin?.lon !== undefined) {
    markers.push({
      id: "origin",
      label: `Origin: ${trip.origin.name}`,
      lat: trip.origin.lat,
      lon: trip.origin.lon,
      order: 0,
    });
  }

  let stopCounter = 1;
  for (const day of trip.itinerary) {
    for (const stop of day.stops) {
      markers.push({
        id: stop.id,
        label: `Day ${day.day} · ${stop.name}`,
        lat: stop.lat,
        lon: stop.lon,
        order: stopCounter++,
      });
    }
  }

  if (
    stopCounter === 1 &&
    trip.destination?.lat !== undefined &&
    trip.destination?.lon !== undefined
  ) {
    markers.push({
      id: "destination",
      label: `Destination: ${trip.destination.name}`,
      lat: trip.destination.lat,
      lon: trip.destination.lon,
      order: 1,
    });
  }

  return markers;
}

export function MapPanel({ trip }: { trip: TripState }) {
  const markers = collectMapMarkers(trip);

  if (markers.length === 0) {
    return (
      <div className="py-16 text-center">
        <p className="text-sm font-medium text-stone-700 dark:text-stone-300">No map pins yet</p>
        <p className="mt-1 text-xs text-stone-400 dark:text-stone-500">
          Verified destinations and stops will appear on the map automatically.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-600 dark:text-stone-400">
        {trip.route ? (
          <span>
            {trip.route.totalDistanceKm} km · ~{Math.round(trip.route.totalDurationMinutes)} min
          </span>
        ) : (
          <span>
            Showing {markers.length} verified marker{markers.length > 1 ? "s" : ""} (route pending)
          </span>
        )}
        {trip.route && <SourceBadge source={trip.route.source} />}
      </div>

      <LeafletMap markers={markers} route={trip.route} />
    </div>
  );
}
