import type { DataSource } from "@/lib/types/trip";

export function SourceBadge({
  source,
  provider,
}: {
  source: DataSource | "osrm" | "haversine_estimate";
  provider?: string;
}) {
  const isVerified = source === "verified" || source === "osrm";
  const label =
    source === "osrm"
      ? "Verified route"
      : source === "haversine_estimate"
        ? "Estimate"
        : isVerified
          ? provider
            ? `Verified · ${provider}`
            : "Verified"
          : "Estimate";

  return (
    <span
      className={`inline-flex items-center gap-1 text-[11px] font-medium ${
        isVerified
          ? "text-emerald-700 dark:text-emerald-400"
          : "text-amber-700 dark:text-amber-400"
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${isVerified ? "bg-emerald-500" : "bg-amber-500"}`}
        aria-hidden="true"
      />
      {label}
    </span>
  );
}
