import type { LlmToolDefinition } from "@/lib/providers/llm";
import { ToolNameSchema, type ToolName } from "@/lib/types/tools";

export const AGENT_TOOL_DEFINITIONS: LlmToolDefinition[] = [
  {
    name: "searchPlaces",
    description:
      "Search for real destinations, attractions, restaurants, stays, or cultural/nature spots using OpenStreetMap (Nominatim/Overpass) and Wikipedia. Never invent places; always call this tool.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "Place name or search query, e.g. 'Hampi' or 'south indian restaurant'" },
        nearLocation: { type: "string", description: "City or region to scope the search, e.g. 'Hampi, Karnataka'" },
        lat: { type: "number", description: "Latitude center for POI search" },
        lon: { type: "number", description: "Longitude center for POI search" },
        category: {
          type: "string",
          enum: ["attraction", "food", "stay", "nature", "culture", "transport"],
        },
        radiusKm: { type: "number", description: "Search radius in km (1-100)" },
        limit: { type: "number", description: "Max results (1-10)" },
      },
      required: ["query"],
    },
  },
  {
    name: "getRoute",
    description:
      "Compute road/walking/cycling route distance, duration, and geometry between 2+ waypoints using OSRM (with Haversine estimate fallback).",
    parameters: {
      type: "object",
      properties: {
        waypoints: {
          type: "array",
          minItems: 2,
          items: {
            type: "object",
            properties: {
              name: { type: "string" },
              lat: { type: "number" },
              lon: { type: "number" },
            },
            required: ["name", "lat", "lon"],
          },
        },
        mode: { type: "string", enum: ["driving", "walking", "cycling"] },
      },
      required: ["waypoints"],
    },
  },
  {
    name: "calculateBudget",
    description:
      "Deterministically calculate INR trip budget breakdown and detect budget conflicts. Never calculate numbers yourself.",
    parameters: {
      type: "object",
      properties: {
        durationDays: { type: "number" },
        travellersCount: { type: "number" },
        budgetPerPerson: { type: ["number", "null"] },
        transport: { type: "string", enum: ["train", "bus", "flight", "car", "bike", "mixed"] },
        totalDistanceKm: { type: "number" },
        pace: { type: "string", enum: ["relaxed", "moderate", "packed"] },
        stopCostsPerPerson: { type: "array", items: { type: "number" } },
      },
      required: ["durationDays", "travellersCount"],
    },
  },
  {
    name: "updateTripState",
    description:
      "Patch top-level trip metadata (origin, destination, durationDays, travellers, budgetPerPerson, transport, interests, preferences) without wiping itinerary.",
    parameters: {
      type: "object",
      properties: {
        title: { type: "string" },
        origin: {
          type: ["object", "null"],
          properties: {
            name: { type: "string" },
            lat: { type: "number" },
            lon: { type: "number" },
            verified: { type: "boolean" },
            country: { type: "string" },
            summary: { type: "string" },
          },
          required: ["name", "verified"],
        },
        destination: {
          type: ["object", "null"],
          properties: {
            name: { type: "string" },
            lat: { type: "number" },
            lon: { type: "number" },
            verified: { type: "boolean" },
            country: { type: "string" },
            summary: { type: "string" },
          },
          required: ["name", "verified"],
        },
        durationDays: { type: ["number", "null"] },
        travellers: {
          type: ["object", "null"],
          properties: {
            count: { type: "number" },
            type: { type: "string", enum: ["solo", "couple", "family", "friends", "business"] },
          },
          required: ["count"],
        },
        budgetPerPerson: { type: ["number", "null"] },
        transport: { type: ["string", "null"], enum: ["train", "bus", "flight", "car", "bike", "mixed", null] },
        interests: { type: "array", items: { type: "string" } },
        preferences: {
          type: "object",
          properties: {
            pace: { type: "string", enum: ["relaxed", "moderate", "packed"] },
            maxTravelHours: { type: "number" },
            dietary: { type: "string" },
            notes: { type: "array", items: { type: "string" } },
          },
        },
      },
    },
  },
  {
    name: "updateItinerary",
    description:
      "Apply a minimal patch to the existing itinerary (add_stop, remove_stop, move_stop, replace_stop, trim_days, set_days, reorder_day). Never regenerate unrelated days.",
    parameters: {
      type: "object",
      properties: {
        operation: {
          type: "string",
          enum: ["add_stop", "remove_stop", "move_stop", "replace_stop", "trim_days", "set_days", "reorder_day"],
        },
        day: { type: "number" },
        stopId: { type: "string" },
        targetDay: { type: "number" },
        position: { type: "number" },
        daysCount: { type: "number" },
        dayTitles: { type: "array", items: { type: "string" } },
        orderedStopIds: { type: "array", items: { type: "string" } },
        stop: {
          type: "object",
          properties: {
            id: { type: "string" },
            name: { type: "string" },
            category: { type: "string", enum: ["attraction", "food", "stay", "nature", "culture", "transport"] },
            lat: { type: "number" },
            lon: { type: "number" },
            timeSlot: { type: "string" },
            durationMinutes: { type: "number" },
            estimatedCostPerPerson: { type: "number" },
            description: { type: "string" },
            source: { type: "string", enum: ["verified", "estimate"] },
            sourceProvider: { type: "string" },
            wikiUrl: { type: "string" },
          },
          required: ["id", "name", "category", "lat", "lon", "timeSlot", "durationMinutes", "estimatedCostPerPerson", "description", "source"],
        },
      },
      required: ["operation"],
    },
  },
];

export function isKnownToolName(name: string): name is ToolName {
  return ToolNameSchema.safeParse(name).success;
}
