"use client";

import { CalendarDays, Car, FileDown, IndianRupee, Info, Map, PieChart, Users } from "lucide-react";
import { useState } from "react";
import type { TripState } from "@/lib/types/trip";
import { BudgetPanel } from "./BudgetPanel";
import { ItineraryTimeline } from "./ItineraryTimeline";
import { MapPanel } from "./MapPanel";

type DashboardTab = "itinerary" | "budget" | "map" | "details";

export function DashboardTabs({
  trip,
  isUpdating,
  onRemoveStop,
  onExportPdf,
}: {
  trip: TripState;
  isUpdating: boolean;
  onRemoveStop: (day: number, stopId: string) => void;
  onExportPdf?: () => void;
}) {
  const [activeTab, setActiveTab] = useState<DashboardTab>("itinerary");

  const tabs: Array<{ id: DashboardTab; label: string; icon: typeof CalendarDays }> = [
    { id: "itinerary", label: "Itinerary", icon: CalendarDays },
    { id: "budget", label: "Budget", icon: PieChart },
    { id: "map", label: "Map", icon: Map },
    { id: "details", label: "Details", icon: Info },
  ];

  const routeHeadline =
    trip.origin && trip.destination
      ? `${trip.origin.name} → ${trip.destination.name}`
      : trip.title || (trip.destination ? trip.destination.name : "Your next journey");

  const heroImage = trip.destination?.imageUrl;

  return (
    <section
      aria-label="Trip Dashboard"
      className="flex h-full flex-col overflow-hidden rounded-3xl border border-white/80 bg-white/75 shadow-[0_24px_60px_-15px_rgba(15,23,42,0.1)] backdrop-blur-xl"
    >
      {/* Trip Hero Header matching reference layout */}
      <div className="relative min-h-[148px] overflow-hidden bg-gradient-to-r from-[#e5eff6] via-[#f2f6fa] to-[#fae9d8] px-7 py-6">
        {heroImage ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={heroImage}
              alt={trip.destination?.name ?? "Destination"}
              style={{
                maskImage: "linear-gradient(to right, transparent 0%, black 42%)",
                WebkitMaskImage: "linear-gradient(to right, transparent 0%, black 42%)",
              }}
              className="pointer-events-none absolute inset-y-0 right-0 h-full w-3/5 object-cover object-center"
            />
          </>
        ) : (
          <svg
            viewBox="0 0 400 160"
            className="pointer-events-none absolute inset-y-0 right-0 h-full w-1/2 opacity-30"
            preserveAspectRatio="xMaxYMax slice"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="roam-arch-grad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#d97706" stopOpacity="0.15" />
                <stop offset="100%" stopColor="#0d9488" stopOpacity="0.3" />
              </linearGradient>
            </defs>
            <path
              d="M40,160 L40,95 Q80,55 120,95 L120,160 Z M150,160 L150,70 Q200,25 250,70 L250,160 Z M280,160 L280,105 Q325,65 370,105 L370,160 Z"
              fill="url(#roam-arch-grad)"
            />
          </svg>
        )}

        <div className="relative z-10 max-w-[70%]">
          <p className="text-[11px] font-semibold tracking-[0.14em] text-slate-500 uppercase">
            Your Trip
          </p>
          <h2 className="mt-1.5 text-2xl font-semibold tracking-tight text-slate-900 sm:text-[26px]">
            {routeHeadline}
          </h2>

          <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs font-medium text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              {trip.durationDays
                ? `${trip.durationDays} day${trip.durationDays > 1 ? "s" : ""}`
                : "Flexible dates"}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Users className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              {trip.travellers
                ? `${trip.travellers.count} traveller${trip.travellers.count > 1 ? "s" : ""}`
                : "1 traveller"}
            </span>
            <span className="inline-flex items-center gap-1.5 capitalize">
              <Car className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              {trip.transport ?? "Any transport"}
            </span>
            {trip.budgetPerPerson !== null && (
              <span className="inline-flex items-center gap-1">
                <IndianRupee className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                {trip.budgetPerPerson.toLocaleString("en-IN")}/person
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Pill Tab Navigation */}
      <div
        role="tablist"
        aria-label="Dashboard sections"
        className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-6 py-3"
      >
        <div className="flex items-center gap-2">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={selected}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                  selected
                    ? "bg-teal-500/12 text-teal-900 shadow-2xs"
                    : "text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {onExportPdf && (
          <button
            type="button"
            onClick={onExportPdf}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200/80 bg-white/80 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-teal-500/50 hover:text-teal-800"
          >
            <FileDown className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
            <span>Export PDF</span>
          </button>
        )}
      </div>

      {/* Tab Content */}
      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
        {activeTab === "itinerary" && (
          <ItineraryTimeline trip={trip} isUpdating={isUpdating} onRemoveStop={onRemoveStop} />
        )}
        {activeTab === "budget" && <BudgetPanel trip={trip} />}
        {activeTab === "map" && <MapPanel trip={trip} />}
        {activeTab === "details" && (
          <div className="space-y-4 text-xs text-slate-600">
            <div className="grid grid-cols-2 gap-4 rounded-2xl border border-slate-100 bg-slate-50/60 p-4">
              <div>
                <p className="text-slate-400">Origin</p>
                <p className="mt-0.5 font-medium text-slate-900">
                  {trip.origin?.name ?? "Not set"}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Destination</p>
                <p className="mt-0.5 font-medium text-slate-900">
                  {trip.destination?.name ?? "Not set"}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Pace</p>
                <p className="mt-0.5 font-medium text-slate-900 capitalize">
                  {trip.preferences.pace ?? "Moderate"}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Max Travel Hours</p>
                <p className="mt-0.5 font-medium text-slate-900">
                  {trip.preferences.maxTravelHours ? `${trip.preferences.maxTravelHours}h` : "Flexible"}
                </p>
              </div>
            </div>

            {trip.interests.length > 0 && (
              <div>
                <p className="mb-1.5 font-medium text-slate-700">Interests</p>
                <div className="flex flex-wrap gap-1.5">
                  {trip.interests.map((interest) => (
                    <span
                      key={interest}
                      className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700"
                    >
                      {interest}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {trip.preferences.notes.length > 0 && (
              <div>
                <p className="mb-1.5 font-medium text-slate-700">Notes</p>
                <ul className="list-disc space-y-1 pl-4">
                  {trip.preferences.notes.map((note, idx) => (
                    <li key={idx}>{note}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
