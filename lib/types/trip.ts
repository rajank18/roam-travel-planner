import { z } from "zod";

export const TRIP_SCHEMA_VERSION = 1 as const;

export const DataSourceSchema = z.enum(["verified", "estimate"]);
export type DataSource = z.infer<typeof DataSourceSchema>;

export const PlaceRefSchema = z.object({
  name: z.string().trim().min(1).max(200),
  lat: z.number().min(-90).max(90).optional(),
  lon: z.number().min(-180).max(180).optional(),
  verified: z.boolean(),
  country: z.string().trim().max(100).optional(),
  summary: z.string().trim().max(600).optional(),
  imageUrl: z.string().url().optional(),
});
export type PlaceRef = z.infer<typeof PlaceRefSchema>;

export const TransportModeSchema = z.enum([
  "train",
  "bus",
  "flight",
  "car",
  "bike",
  "mixed",
]);
export type TransportMode = z.infer<typeof TransportModeSchema>;

export const StopCategorySchema = z.enum([
  "attraction",
  "food",
  "stay",
  "nature",
  "culture",
  "transport",
]);
export type StopCategory = z.infer<typeof StopCategorySchema>;

export const ItineraryStopSchema = z.object({
  id: z.string().min(1).max(80),
  name: z.string().trim().min(1).max(200),
  category: StopCategorySchema,
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  timeSlot: z.string().trim().max(40),
  durationMinutes: z.number().int().min(15).max(1440),
  estimatedCostPerPerson: z.number().min(0).max(1_000_000),
  description: z.string().trim().max(500),
  source: DataSourceSchema,
  sourceProvider: z.string().trim().max(80).optional(),
  wikiUrl: z.string().url().optional(),
  distanceFromPrevKm: z.number().min(0).optional(),
});
export type ItineraryStop = z.infer<typeof ItineraryStopSchema>;

export const ItineraryDaySchema = z.object({
  day: z.number().int().min(1).max(30),
  title: z.string().trim().min(1).max(160),
  stops: z.array(ItineraryStopSchema).max(20),
});
export type ItineraryDay = z.infer<typeof ItineraryDaySchema>;

export const BudgetCategorySchema = z.enum([
  "transport",
  "stay",
  "food",
  "activities",
  "buffer",
]);
export type BudgetCategory = z.infer<typeof BudgetCategorySchema>;

export const BudgetLineItemSchema = z.object({
  category: BudgetCategorySchema,
  label: z.string().trim().min(1).max(100),
  perPerson: z.number().min(0),
  totalGroup: z.number().min(0),
  source: DataSourceSchema,
  notes: z.string().trim().max(200).optional(),
});
export type BudgetLineItem = z.infer<typeof BudgetLineItemSchema>;

export const BudgetBreakdownSchema = z.object({
  currency: z.literal("INR"),
  totalPerPerson: z.number().min(0),
  totalGroup: z.number().min(0),
  withinBudget: z.boolean().nullable(),
  remainingPerPerson: z.number().nullable(),
  items: z.array(BudgetLineItemSchema),
  lastCalculatedAt: z.string(),
});
export type BudgetBreakdown = z.infer<typeof BudgetBreakdownSchema>;

export const RouteLegSchema = z.object({
  fromName: z.string().trim().min(1).max(200),
  toName: z.string().trim().min(1).max(200),
  distanceKm: z.number().min(0),
  durationMinutes: z.number().min(0),
});
export type RouteLeg = z.infer<typeof RouteLegSchema>;

export const RouteSourceSchema = z.enum(["osrm", "haversine_estimate"]);
export type RouteSource = z.infer<typeof RouteSourceSchema>;

export const RouteSummarySchema = z.object({
  legs: z.array(RouteLegSchema),
  totalDistanceKm: z.number().min(0),
  totalDurationMinutes: z.number().min(0),
  source: RouteSourceSchema,
  geometry: z.array(z.tuple([z.number(), z.number()])).max(2000).optional(),
});
export type RouteSummary = z.infer<typeof RouteSummarySchema>;

export const TripDiffEntrySchema = z.object({
  field: z.string().min(1).max(80),
  action: z.enum(["added", "removed", "updated"]),
  summary: z.string().min(1).max(240),
});
export type TripDiffEntry = z.infer<typeof TripDiffEntrySchema>;

export const PaceSchema = z.enum(["relaxed", "moderate", "packed"]);
export type Pace = z.infer<typeof PaceSchema>;

export const TravellersSchema = z.object({
  count: z.number().int().min(1).max(50),
  type: z.enum(["solo", "couple", "family", "friends", "business"]).optional(),
});
export type Travellers = z.infer<typeof TravellersSchema>;

export const TripPreferencesSchema = z.object({
  pace: PaceSchema.optional(),
  maxTravelHours: z.number().min(0.5).max(48).optional(),
  dietary: z.string().trim().max(100).optional(),
  notes: z.array(z.string().trim().max(200)).max(20),
});
export type TripPreferences = z.infer<typeof TripPreferencesSchema>;

export const TripStateSchema = z.object({
  schemaVersion: z.literal(TRIP_SCHEMA_VERSION),
  id: z.string().min(1).max(80),
  title: z.string().trim().max(160).optional(),
  origin: PlaceRefSchema.nullable(),
  destination: PlaceRefSchema.nullable(),
  durationDays: z.number().int().min(1).max(30).nullable(),
  travellers: TravellersSchema.nullable(),
  budgetPerPerson: z.number().min(0).max(10_000_000).nullable(),
  currency: z.literal("INR"),
  transport: TransportModeSchema.nullable(),
  interests: z.array(z.string().trim().min(1).max(60)).max(20),
  preferences: TripPreferencesSchema,
  itinerary: z.array(ItineraryDaySchema).max(30),
  budgetBreakdown: BudgetBreakdownSchema.nullable(),
  route: RouteSummarySchema.nullable(),
  lastDiff: z.array(TripDiffEntrySchema).max(50),
  lastUpdated: z.string(),
});
export type TripState = z.infer<typeof TripStateSchema>;
