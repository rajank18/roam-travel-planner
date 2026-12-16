import {
  CalculateBudgetInputSchema,
  type CalculateBudgetOutput,
} from "@/lib/types/tools";
import type { BudgetLineItem, Pace, TransportMode } from "@/lib/types/trip";

const TRANSPORT_COST_PER_KM_INR: Record<TransportMode, number> = {
  bus: 2.2,
  train: 2.8,
  bike: 3.5,
  car: 7.5,
  mixed: 4.5,
  flight: 11.0,
};

const TRANSPORT_BASE_INR: Record<TransportMode, number> = {
  bus: 150,
  train: 250,
  bike: 100,
  car: 400,
  mixed: 300,
  flight: 2800,
};

const STAY_PER_NIGHT_INR: Record<Pace, number> = {
  relaxed: 1800,
  moderate: 1300,
  packed: 900,
};

const FOOD_PER_DAY_INR: Record<Pace, number> = {
  relaxed: 800,
  moderate: 650,
  packed: 500,
};

const DEFAULT_ACTIVITY_PER_DAY_INR: Record<Pace, number> = {
  relaxed: 350,
  moderate: 500,
  packed: 700,
};

function roundInr(value: number): number {
  return Math.max(0, Math.round(value));
}

/**
 * Deterministic INR budget calculator. The LLM never computes numbers;
 * all arithmetic and conflict checks happen here.
 */
export function calculateBudget(rawInput: unknown): CalculateBudgetOutput {
  const input = CalculateBudgetInputSchema.parse(rawInput);
  const { durationDays, travellersCount, budgetPerPerson, transport, totalDistanceKm, pace, stopCostsPerPerson } =
    input;

  const nights = Math.max(0, durationDays - 1);

  // Car/bike fuel scales across the group; public transit scales per person.
  const rawTransportPerPerson =
    transport === "car"
      ? (TRANSPORT_BASE_INR[transport] + totalDistanceKm * TRANSPORT_COST_PER_KM_INR[transport]) /
        Math.min(travellersCount, 4)
      : TRANSPORT_BASE_INR[transport] + totalDistanceKm * TRANSPORT_COST_PER_KM_INR[transport];

  const transportPerPerson = roundInr(rawTransportPerPerson);
  const stayPerPerson = roundInr(nights * STAY_PER_NIGHT_INR[pace]);
  const foodPerPerson = roundInr(durationDays * FOOD_PER_DAY_INR[pace]);

  const explicitStopTotal = stopCostsPerPerson.reduce((sum, cost) => sum + cost, 0);
  const activitiesPerPerson = roundInr(
    explicitStopTotal > 0 ? explicitStopTotal : durationDays * DEFAULT_ACTIVITY_PER_DAY_INR[pace],
  );

  const subtotalPerPerson = transportPerPerson + stayPerPerson + foodPerPerson + activitiesPerPerson;
  const bufferPerPerson = roundInr(subtotalPerPerson * 0.1);
  const totalPerPerson = subtotalPerPerson + bufferPerPerson;
  const totalGroup = totalPerPerson * travellersCount;

  const items: BudgetLineItem[] = [
    {
      category: "transport",
      label: `Transport (${transport})`,
      perPerson: transportPerPerson,
      totalGroup: transportPerPerson * travellersCount,
      source: "estimate",
      notes: totalDistanceKm > 0 ? `Based on ~${Math.round(totalDistanceKm)} km` : "Base local transit estimate",
    },
    {
      category: "stay",
      label: nights > 0 ? `Stay (${nights} night${nights > 1 ? "s" : ""})` : "Stay (Day trip)",
      perPerson: stayPerPerson,
      totalGroup: stayPerPerson * travellersCount,
      source: "estimate",
    },
    {
      category: "food",
      label: `Meals (${durationDays} day${durationDays > 1 ? "s" : ""})`,
      perPerson: foodPerPerson,
      totalGroup: foodPerPerson * travellersCount,
      source: "estimate",
    },
    {
      category: "activities",
      label: "Attractions & entry fees",
      perPerson: activitiesPerPerson,
      totalGroup: activitiesPerPerson * travellersCount,
      source: explicitStopTotal > 0 ? "estimate" : "estimate",
    },
    {
      category: "buffer",
      label: "10% Contingency buffer",
      perPerson: bufferPerPerson,
      totalGroup: bufferPerPerson * travellersCount,
      source: "estimate",
    },
  ];

  const withinBudget = budgetPerPerson === null ? null : totalPerPerson <= budgetPerPerson;
  const remainingPerPerson = budgetPerPerson === null ? null : budgetPerPerson - totalPerPerson;

  let conflict: CalculateBudgetOutput["conflict"];
  if (budgetPerPerson !== null && totalPerPerson > budgetPerPerson) {
    const shortfall = totalPerPerson - budgetPerPerson;
    const alternatives: string[] = [];
    if (durationDays > 1) {
      alternatives.push(`Shorten to a 1-day trip to eliminate overnight stay (~₹${stayPerPerson} saved per person).`);
    }
    if (transport === "flight" || transport === "car") {
      alternatives.push("Switch transport to train or state bus to cut travel costs.");
    }
    alternatives.push("Prioritize free public attractions, parks, and local street food.");

    conflict = {
      reason: `Estimated cost is ₹${totalPerPerson.toLocaleString("en-IN")}/person, which exceeds your ₹${budgetPerPerson.toLocaleString("en-IN")}/person budget by ₹${shortfall.toLocaleString("en-IN")}.`,
      minimumEstimatedPerPerson: totalPerPerson,
      alternatives,
    };
  }

  return {
    breakdown: {
      currency: "INR",
      totalPerPerson,
      totalGroup,
      withinBudget,
      remainingPerPerson,
      items,
      lastCalculatedAt: new Date().toISOString(),
    },
    conflict,
  };
}
