"use client";

import { ExternalLink, Trash2 } from "lucide-react";
import { SourceBadge } from "@/components/ui/SourceBadge";
import type { TripDiffEntry, TripState } from "@/lib/types/trip";

export function ItineraryTimeline({
  trip,
  isUpdating,
  onRemoveStop,
}: {
  trip: TripState;
  isUpdating: boolean;
  onRemoveStop?: (day: number, stopId: string) => void;
}) {
  if (isUpdating && trip.itinerary.length === 0) {
    return (
      <div className="space-y-3" aria-busy="true" aria-label="Loading itinerary">
        {[1, 2].map((n) => (
          <div key={n} className="h-24 animate-pulse rounded-2xl bg-slate-100" />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {trip.lastDiff.length > 0 && (
        <div
          role="status"
          className="rounded-2xl bg-teal-500/8 px-4 py-2.5 text-xs text-teal-900"
        >
          <span className="font-semibold">What changed: </span>
          {trip.lastDiff.length <= 3
            ? trip.lastDiff.map((d: TripDiffEntry) => d.summary).join(" · ")
            : `${trip.lastDiff
                .slice(-2)
                .map((d: TripDiffEntry) => d.summary)
                .join(" · ")} (+${trip.lastDiff.length - 2} more updates)`}
        </div>
      )}

      {trip.itinerary.length === 0 ? (
        <div className="py-14 text-center">
          <p className="text-sm font-medium text-slate-700">No itinerary yet</p>
          <p className="mt-1 text-xs text-slate-400">
            Your day-by-day plan will appear here as you speak or type to Roam.
          </p>
        </div>
      ) : (
        trip.itinerary.map((day) => {
          const normalizedTitle = day.title.trim();
          const isRedundantDayTitle =
            normalizedTitle.toLowerCase() === `day ${day.day}` ||
            normalizedTitle.toLowerCase().startsWith(`day ${day.day} `);
          const headingText = isRedundantDayTitle
            ? normalizedTitle
            : `Day ${day.day} · ${normalizedTitle}`;

          return (
          <div key={day.day} className="space-y-2">
            <div className="flex items-baseline justify-between border-b border-slate-100 pb-2">
              <h3 className="text-sm font-semibold text-slate-900">{headingText}</h3>
              <span className="text-xs text-slate-400">
                {day.stops.length} stop{day.stops.length === 1 ? "" : "s"}
              </span>
            </div>

            {day.stops.length === 0 ? (
              <p className="py-2 text-xs text-slate-400">No stops scheduled for this day.</p>
            ) : (
              <ol className="divide-y divide-slate-100">
                {day.stops.map((stop, idx) => (
                  <li key={stop.id} className="group flex items-start gap-3 py-3">
                    <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-teal-500/12 text-xs font-semibold text-teal-800 tabular-nums">
                      {idx + 1}
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="truncate text-sm font-medium text-slate-900">{stop.name}</h4>
                        <div className="flex items-center gap-2">
                          <SourceBadge source={stop.source} provider={stop.sourceProvider} />
                          {onRemoveStop && (
                            <button
                              type="button"
                              onClick={() => onRemoveStop(day.day, stop.id)}
                              aria-label={`Remove ${stop.name} from Day ${day.day}`}
                              className="rounded-lg p-1 text-slate-400 opacity-70 transition hover:bg-rose-50 hover:text-rose-600 group-hover:opacity-100"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span>{stop.timeSlot || `${stop.durationMinutes} min`}</span>
                        <span>·</span>
                        <span className="capitalize">{stop.category}</span>
                        <span>·</span>
                        <span>
                          {stop.estimatedCostPerPerson > 0
                            ? `~₹${stop.estimatedCostPerPerson.toLocaleString("en-IN")}/person`
                            : "Free"}
                        </span>
                      </div>

                      {stop.description && (
                        <p className="mt-1 text-xs leading-relaxed text-slate-600">
                          {stop.description}
                        </p>
                      )}

                      {stop.wikiUrl && (
                        <a
                          href={stop.wikiUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-teal-700 hover:underline"
                        >
                          <span>Wikipedia</span>
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </div>
          );
        })
      )}
    </div>
  );
}
