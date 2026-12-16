import { z } from "zod";
import {
  BudgetBreakdownSchema,
  DataSourceSchema,
  ItineraryStopSchema,
  PaceSchema,
  PlaceRefSchema,
  RouteLegSchema,
  RouteSourceSchema,
  StopCategorySchema,
  TransportModeSchema,
  TravellersSchema,
  TripDiffEntrySchema,
  TripPreferencesSchema,
} from "./trip";

export const SearchPlacesInputSchema = z.object({
  query: z.string().trim().min(1).max(160),
  nearLocation: z.string().trim().max(160).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lon: z.number().min(-180).max(180).optional(),
  category: StopCategorySchema.optional(),
  radiusKm: z.number().min(1).max(100).default(25),
  limit: z.number().int().min(1).max(10).default(6),
});
export type SearchPlacesInput = z.infer<typeof SearchPlacesInputSchema>;

export const PlaceCandidateSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  category: StopCategorySchema,
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  address: z.string().optional(),
  summary: z.string().optional(),
  wikiUrl: z.string().url().optional(),
  imageUrl: z.string().url().optional(),
  source: DataSourceSchema,
  provider: z.string(),
});
export type PlaceCandidate = z.infer<typeof PlaceCandidateSchema>;

export const SearchPlacesOutputSchema = z.object({
  places: z.array(PlaceCandidateSchema),
  disambiguationRequired: z.boolean(),
  warning: z.string().optional(),
  cached: z.boolean().optional(),
});
export type SearchPlacesOutput = z.infer<typeof SearchPlacesOutputSchema>;

export const RouteWaypointSchema = z.object({
  name: z.string().trim().min(1).max(200),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
});
export type RouteWaypoint = z.infer<typeof RouteWaypointSchema>;

export const GetRouteInputSchema = z.object({
  waypoints: z.array(RouteWaypointSchema).min(2).max(25),
  mode: z.enum(["driving", "walking", "cycling"]).default("driving"),
});
export type GetRouteInput = z.infer<typeof GetRouteInputSchema>;

export const GetRouteOutputSchema = z.object({
  legs: z.array(RouteLegSchema),
  totalDistanceKm: z.number().min(0),
  totalDurationMinutes: z.number().min(0),
  source: RouteSourceSchema,
  geometry: z.array(z.tuple([z.number(), z.number()])).optional(),
  warning: z.string().optional(),
  cached: z.boolean().optional(),
});
export type GetRouteOutput = z.infer<typeof GetRouteOutputSchema>;

export const CalculateBudgetInputSchema = z.object({
  durationDays: z.number().int().min(1).max(30),
  travellersCount: z.number().int().min(1).max(50).default(1),
  budgetPerPerson: z.number().min(0).max(10_000_000).nullable().default(null),
  transport: TransportModeSchema.default("train"),
  totalDistanceKm: z.number().min(0).max(50_000).default(0),
  pace: PaceSchema.default("moderate"),
  stopCostsPerPerson: z.array(z.number().min(0)).default([]),
});
export type CalculateBudgetInput = z.infer<typeof CalculateBudgetInputSchema>;

export const BudgetConflictSchema = z.object({
  reason: z.string(),
  minimumEstimatedPerPerson: z.number().min(0),
  alternatives: z.array(z.string()),
});
export type BudgetConflict = z.infer<typeof BudgetConflictSchema>;

export const CalculateBudgetOutputSchema = z.object({
  breakdown: BudgetBreakdownSchema,
  conflict: BudgetConflictSchema.optional(),
});
export type CalculateBudgetOutput = z.infer<typeof CalculateBudgetOutputSchema>;

export const UpdateItineraryOperationSchema = z.enum([
  "add_stop",
  "remove_stop",
  "move_stop",
  "replace_stop",
  "trim_days",
  "set_days",
  "reorder_day",
]);
export type UpdateItineraryOperation = z.infer<typeof UpdateItineraryOperationSchema>;

export const UpdateItineraryInputSchema = z.object({
  operation: UpdateItineraryOperationSchema,
  day: z.number().int().min(1).max(30).optional(),
  stopId: z.string().min(1).optional(),
  targetDay: z.number().int().min(1).max(30).optional(),
  position: z.number().int().min(0).max(20).optional(),
  stop: ItineraryStopSchema.optional(),
  daysCount: z.number().int().min(1).max(30).optional(),
  dayTitles: z.array(z.string().trim().min(1).max(160)).optional(),
  orderedStopIds: z.array(z.string().min(1)).optional(),
});
export type UpdateItineraryInput = z.infer<typeof UpdateItineraryInputSchema>;

export const UpdateItineraryOutputSchema = z.object({
  applied: z.boolean(),
  diff: z.array(TripDiffEntrySchema),
  dayCount: z.number().int().min(0),
  totalStops: z.number().int().min(0),
  error: z.string().optional(),
});
export type UpdateItineraryOutput = z.infer<typeof UpdateItineraryOutputSchema>;

export const UpdateTripStateInputSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  origin: PlaceRefSchema.nullable().optional(),
  destination: PlaceRefSchema.nullable().optional(),
  durationDays: z.number().int().min(1).max(30).nullable().optional(),
  travellers: TravellersSchema.nullable().optional(),
  budgetPerPerson: z.number().min(0).max(10_000_000).nullable().optional(),
  transport: TransportModeSchema.nullable().optional(),
  interests: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
  preferences: TripPreferencesSchema.partial().optional(),
});
export type UpdateTripStateInput = z.infer<typeof UpdateTripStateInputSchema>;

export const UpdateTripStateOutputSchema = z.object({
  applied: z.boolean(),
  diff: z.array(TripDiffEntrySchema),
  conflicts: z.array(z.string()),
});
export type UpdateTripStateOutput = z.infer<typeof UpdateTripStateOutputSchema>;

export const ToolNameSchema = z.enum([
  "searchPlaces",
  "getRoute",
  "calculateBudget",
  "updateItinerary",
  "updateTripState",
]);
export type ToolName = z.infer<typeof ToolNameSchema>;
