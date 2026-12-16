"use client";

export function TripHeader({
  savedCount,
  statusMessage,
  onNewTrip,
  onSaveTrip,
  onOpenSaved,
  onShareTrip,
}: {
  savedCount: number;
  statusMessage: string | null;
  onNewTrip: () => void;
  onSaveTrip: () => void;
  onOpenSaved: () => void;
  onShareTrip: () => void;
}) {
  return (
    <header className="border-b border-stone-200/80 bg-stone-50/90 px-4 py-3 backdrop-blur dark:border-stone-800 dark:bg-stone-950/90 sm:px-6">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-2.5">
          <h1 className="text-base font-semibold tracking-tight text-stone-900 dark:text-stone-100">
            Roam
          </h1>
          <span className="text-xs text-stone-400 dark:text-stone-500">Voice travel planner</span>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {statusMessage && (
            <span
              role="status"
              className="mr-2 text-xs font-medium text-teal-700 dark:text-teal-400"
            >
              {statusMessage}
            </span>
          )}

          <button
            type="button"
            onClick={onNewTrip}
            className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-stone-600 transition hover:bg-stone-200/70 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100"
          >
            New
          </button>

          <button
            type="button"
            onClick={onSaveTrip}
            className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-stone-600 transition hover:bg-stone-200/70 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100"
          >
            Save
          </button>

          <button
            type="button"
            onClick={onOpenSaved}
            className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-stone-600 transition hover:bg-stone-200/70 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100"
          >
            Saved ({savedCount})
          </button>

          <button
            type="button"
            onClick={onShareTrip}
            className="ml-1 rounded-lg bg-stone-900 px-3 py-1.5 text-xs font-medium text-stone-50 transition hover:bg-stone-800 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-200"
          >
            Share
          </button>
        </div>
      </div>
    </header>
  );
}
