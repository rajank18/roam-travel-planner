"use client";

import { AlertTriangle, CheckCircle2, Info } from "lucide-react";
import { SourceBadge } from "@/components/ui/SourceBadge";
import type { TripState } from "@/lib/types/trip";

const CATEGORY_HEX: Record<string, string> = {
  transport: "#38bdf8",
  stay: "#818cf8",
  food: "#fbbf24",
  activities: "#0d9488",
  buffer: "#cbd5e1",
};

const CATEGORY_DOT: Record<string, string> = {
  transport: "bg-sky-400",
  stay: "bg-indigo-400",
  food: "bg-amber-400",
  activities: "bg-teal-600",
  buffer: "bg-slate-300",
};

export function BudgetPanel({ trip }: { trip: TripState }) {
  const breakdown = trip.budgetBreakdown;

  if (!breakdown) {
    return (
      <div className="py-16 text-center">
        <p className="text-sm font-medium text-slate-700">Budget not calculated yet</p>
        <p className="mt-1 text-xs text-slate-400">
          Share your duration, group size, or budget limit for a deterministic INR breakdown.
        </p>
      </div>
    );
  }

  const total = Math.max(1, breakdown.totalPerPerson);
  const overBudget = breakdown.withinBudget === false;

  // Build SVG donut segments (circumference = 2 * pi * r = 2 * pi * 54 ≈ 339.292).
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  const segments = breakdown.items.reduce<
    Array<{ category: string; dashArray: string; dashOffset: number }>
  >((acc, item) => {
    const prevUsed = acc.reduce((sum, s) => sum + parseFloat(s.dashArray.split(" ")[0]), 0);
    const len = (item.perPerson / total) * circumference;
    acc.push({
      category: item.category,
      dashArray: `${len} ${circumference - len}`,
      dashOffset: -prevUsed,
    });
    return acc;
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500">
            Total ({trip.travellers?.count ?? 1} traveller
            {(trip.travellers?.count ?? 1) > 1 ? "s" : ""})
          </p>
          <p className="mt-0.5 text-3xl font-bold tracking-tight text-slate-900 tabular-nums">
            ₹{breakdown.totalGroup.toLocaleString("en-IN")}
          </p>
          {trip.budgetPerPerson !== null && (
            <p className="mt-0.5 text-xs text-slate-400">
              Target ₹{trip.budgetPerPerson.toLocaleString("en-IN")}/person
            </p>
          )}
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-1.5">
          <SourceBadge source="estimate" />
        </div>
      </div>

      {/* Donut Chart + Legend */}
      <div className="grid grid-cols-1 items-center gap-6 sm:grid-cols-12">
        <div className="relative mx-auto flex h-36 w-36 items-center justify-center sm:col-span-5">
          <svg viewBox="0 0 140 140" className="h-36 w-36 -rotate-90" aria-hidden="true">
            <circle
              cx="70"
              cy="70"
              r={radius}
              fill="none"
              stroke="#f1f5f9"
              strokeWidth="16"
            />
            {segments.map((seg) => (
              <circle
                key={seg.category}
                cx="70"
                cy="70"
                r={radius}
                fill="none"
                stroke={CATEGORY_HEX[seg.category] ?? "#94a3b8"}
                strokeWidth="16"
                strokeDasharray={seg.dashArray}
                strokeDashoffset={seg.dashOffset}
              />
            ))}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-base font-bold text-slate-900 tabular-nums">
              ₹{breakdown.totalPerPerson.toLocaleString("en-IN")}
            </span>
            <span className="text-[11px] text-slate-400">Per person</span>
          </div>
        </div>

        <ul className="space-y-3 sm:col-span-7">
          {breakdown.items.map((item) => {
            const pct = Math.round((item.perPerson / total) * 100);
            return (
              <li key={item.category} className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2.5">
                  <span
                    className={`h-2.5 w-2.5 shrink-0 rounded-full ${CATEGORY_DOT[item.category] ?? "bg-slate-400"}`}
                    aria-hidden="true"
                  />
                  <span className="font-medium text-slate-700">{item.label}</span>
                </div>
                <div className="font-semibold text-slate-900 tabular-nums">
                  ₹{item.perPerson.toLocaleString("en-IN")}{" "}
                  <span className="font-normal text-slate-400">({pct}%)</span>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      {/* Deterministic status callout */}
      <div
        role="status"
        className={`flex items-center justify-between gap-2 rounded-2xl px-4 py-3 text-xs ${
          breakdown.withinBudget === null
            ? "bg-teal-500/8 text-teal-900"
            : overBudget
              ? "bg-rose-500/10 text-rose-800"
              : "bg-teal-500/10 text-teal-900"
        }`}
      >
        <div className="flex items-center gap-2">
          {overBudget ? (
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-600" aria-hidden="true" />
          )}
          <span>
            {breakdown.withinBudget === null
              ? `Estimated cost per person: ₹${breakdown.totalPerPerson.toLocaleString("en-IN")} (Deterministic INR math)`
              : overBudget
                ? `Over target budget by ₹${Math.abs(breakdown.remainingPerPerson ?? 0).toLocaleString("en-IN")} per person.`
                : `Within budget with ₹${(breakdown.remainingPerPerson ?? 0).toLocaleString("en-IN")} remaining per person.`}
          </span>
        </div>
        <Info className="h-3.5 w-3.5 shrink-0 opacity-50" aria-hidden="true" />
      </div>
    </div>
  );
}
