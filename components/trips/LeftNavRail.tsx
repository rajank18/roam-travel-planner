"use client";

import { Bookmark, Compass, FileDown, Home, Plus } from "lucide-react";

export function LeftNavRail({
  savedCount,
  onNewTrip,
  onSaveTrip,
  onOpenSaved,
  onExportPdf,
}: {
  savedCount: number;
  onNewTrip: () => void;
  onSaveTrip: () => void;
  onOpenSaved: () => void;
  onExportPdf: () => void;
}) {
  return (
    <aside
      aria-label="Primary navigation"
      className="flex items-center justify-between border-b border-white/70 bg-white/60 px-4 py-2.5 backdrop-blur-xl lg:w-16 lg:flex-col lg:border-r lg:border-b-0 lg:px-0 lg:py-5"
    >
      <div className="flex items-center gap-2 lg:flex-col">
        <div
          className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-600/10 text-teal-700"
          title="Roam"
        >
          <Compass className="h-5 w-5" aria-hidden="true" />
        </div>
      </div>

      <nav className="flex items-center gap-1.5 lg:flex-col lg:gap-3" aria-label="Trip actions">
        <button
          type="button"
          onClick={onNewTrip}
          aria-label="New"
          title="New trip"
          className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-500/10 text-teal-700 transition hover:bg-teal-500/20 focus-visible:outline-2 focus-visible:outline-teal-600"
        >
          <Home className="h-4 w-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={onSaveTrip}
          aria-label="Save"
          title="Save current trip"
          className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-teal-600"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={onOpenSaved}
          aria-label={`Saved (${savedCount})`}
          title={`Saved trips (${savedCount})`}
          className="relative flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-teal-600"
        >
          <Bookmark className="h-4 w-4" aria-hidden="true" />
          {savedCount > 0 && (
            <span className="absolute top-1.5 right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-teal-600 px-1 text-[10px] font-semibold text-white">
              {savedCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onExportPdf}
          aria-label="Download PDF"
          title="Download trip PDF"
          className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-teal-600"
        >
          <FileDown className="h-4 w-4" aria-hidden="true" />
        </button>
      </nav>

      <div className="hidden h-9 w-9 lg:block" aria-hidden="true" />
    </aside>
  );
}
