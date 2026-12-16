import { calculateBudget } from "@/lib/tools/budget";
import {
  UpdateItineraryInputSchema,
  type UpdateItineraryOutput,
  UpdateTripStateInputSchema,
  type UpdateTripStateOutput,
} from "@/lib/types/tools";
import type { ItineraryDay, ItineraryStop, TripDiffEntry, TripState } from "@/lib/types/trip";

function cloneState(state: TripState): TripState {
  return structuredClone(state);
}

function countTotalStops(itinerary: ItineraryDay[]): number {
  return itinerary.reduce((sum, day) => sum + day.stops.length, 0);
}

/**
 * Applies a partial metadata patch to TripState and records minimal diffs.
 */
export function applyTripStatePatch(
  current: TripState,
  rawPatch: unknown,
): { nextState: TripState; result: UpdateTripStateOutput } {
  const patch = UpdateTripStateInputSchema.parse(rawPatch);
  const next = cloneState(current);
  const diff: TripDiffEntry[] = [];
  const conflicts: string[] = [];

  if (patch.title !== undefined && patch.title !== current.title) {
    next.title = patch.title;
    diff.push({ field: "title", action: "updated", summary: `Trip title set to "${patch.title}".` });
  }

  if (patch.origin !== undefined) {
    next.origin = patch.origin;
    diff.push({
      field: "origin",
      action: current.origin ? "updated" : "added",
      summary: patch.origin ? `Origin set to ${patch.origin.name}.` : "Cleared origin.",
    });
  }

  if (patch.destination !== undefined) {
    next.destination = patch.destination;
    diff.push({
      field: "destination",
      action: current.destination ? "updated" : "added",
      summary: patch.destination
        ? `Destination set to ${patch.destination.name}.`
        : "Cleared destination.",
    });
  }

  if (patch.durationDays !== undefined && patch.durationDays !== current.durationDays) {
    next.durationDays = patch.durationDays;
    diff.push({
      field: "durationDays",
      action: current.durationDays ? "updated" : "added",
      summary: patch.durationDays
        ? `Duration updated to ${patch.durationDays} day${patch.durationDays > 1 ? "s" : ""}.`
        : "Cleared duration.",
    });

    if (patch.durationDays !== null && next.itinerary.length > patch.durationDays) {
      const removedCount = next.itinerary.length - patch.durationDays;
      next.itinerary = next.itinerary.slice(0, patch.durationDays);
      diff.push({
        field: "itinerary",
        action: "removed",
        summary: `Trimmed ${removedCount} extra day${removedCount > 1 ? "s" : ""} to match ${patch.durationDays}-day duration.`,
      });
    }
  }

  if (patch.travellers !== undefined) {
    next.travellers = patch.travellers;
    diff.push({
      field: "travellers",
      action: current.travellers ? "updated" : "added",
      summary: patch.travellers
        ? `Travellers set to ${patch.travellers.count}${patch.travellers.type ? ` (${patch.travellers.type})` : ""}.`
        : "Cleared travellers.",
    });
  }

  if (patch.budgetPerPerson !== undefined && patch.budgetPerPerson !== current.budgetPerPerson) {
    next.budgetPerPerson = patch.budgetPerPerson;
    diff.push({
      field: "budgetPerPerson",
      action: current.budgetPerPerson !== null ? "updated" : "added",
      summary:
        patch.budgetPerPerson !== null
          ? `Budget set to ₹${patch.budgetPerPerson.toLocaleString("en-IN")} per person.`
          : "Cleared budget limit.",
    });
  }

  if (patch.transport !== undefined && patch.transport !== current.transport) {
    next.transport = patch.transport;
    diff.push({
      field: "transport",
      action: current.transport ? "updated" : "added",
      summary: patch.transport ? `Transport set to ${patch.transport}.` : "Cleared transport.",
    });
  }

  if (patch.interests !== undefined) {
    next.interests = patch.interests;
    diff.push({
      field: "interests",
      action: "updated",
      summary: `Interests updated (${patch.interests.join(", ") || "none"}).`,
    });
  }

  if (patch.preferences !== undefined) {
    next.preferences = {
      ...next.preferences,
      ...patch.preferences,
      notes: patch.preferences.notes ?? next.preferences.notes,
    };
    diff.push({
      field: "preferences",
      action: "updated",
      summary: "Updated travel preferences.",
    });
  }

  if (
    next.preferences.maxTravelHours !== undefined &&
    next.route &&
    next.route.totalDurationMinutes / 60 > next.preferences.maxTravelHours
  ) {
    const actualHours = (next.route.totalDurationMinutes / 60).toFixed(1);
    conflicts.push(
      `Estimated travel time (${actualHours}h) exceeds your ${next.preferences.maxTravelHours}h limit.`,
    );
  }

  next.lastUpdated = new Date().toISOString();
  return {
    nextState: next,
    result: {
      applied: diff.length > 0,
      diff,
      conflicts,
    },
  };
}

/**
 * Applies a minimal itinerary patch while leaving unrelated days and stops intact.
 */
export function applyItineraryPatch(
  current: TripState,
  rawOp: unknown,
): { nextState: TripState; result: UpdateItineraryOutput } {
  const op = UpdateItineraryInputSchema.parse(rawOp);
  const next = cloneState(current);
  const diff: TripDiffEntry[] = [];

  const fail = (error: string): { nextState: TripState; result: UpdateItineraryOutput } => ({
    nextState: current,
    result: {
      applied: false,
      diff: [],
      dayCount: current.itinerary.length,
      totalStops: countTotalStops(current.itinerary),
      error,
    },
  });

  switch (op.operation) {
    case "set_days": {
      const daysCount = op.daysCount ?? next.durationDays ?? 1;
      const existingByDay = new Map(next.itinerary.map((d) => [d.day, d]));
      const rebuilt: ItineraryDay[] = [];
      for (let d = 1; d <= daysCount; d++) {
        const existing = existingByDay.get(d);
        rebuilt.push(
          existing ?? {
            day: d,
            title: op.dayTitles?.[d - 1] ?? `Day ${d}`,
            stops: [],
          },
        );
      }
      next.itinerary = rebuilt;
      next.durationDays = daysCount;
      diff.push({
        field: "itinerary",
        action: "updated",
        summary: `Itinerary structured for ${daysCount} day${daysCount > 1 ? "s" : ""}.`,
      });
      break;
    }

    case "trim_days": {
      const daysCount = op.daysCount ?? 1;
      if (next.itinerary.length > daysCount) {
        const removed = next.itinerary.length - daysCount;
        next.itinerary = next.itinerary.slice(0, daysCount);
        next.durationDays = daysCount;
        diff.push({
          field: "itinerary",
          action: "removed",
          summary: `Removed ${removed} day${removed > 1 ? "s" : ""}; kept Day 1${daysCount > 1 ? `–${daysCount}` : ""} intact.`,
        });
      }
      break;
    }

    case "add_stop": {
      if (!op.stop) return fail("add_stop requires a stop object.");
      const targetDayNum = op.day ?? 1;
      let dayObj = next.itinerary.find((d) => d.day === targetDayNum);
      if (!dayObj) {
        for (let d = next.itinerary.length + 1; d <= targetDayNum; d++) {
          next.itinerary.push({
            day: d,
            title: op.dayTitles?.[d - 1] ?? `Day ${d}`,
            stops: [],
          });
        }
        dayObj = next.itinerary.find((d) => d.day === targetDayNum);
      }
      if (!dayObj) return fail(`Could not locate Day ${targetDayNum}.`);

      const pos =
        op.position !== undefined
          ? Math.max(0, Math.min(op.position, dayObj.stops.length))
          : dayObj.stops.length;
      dayObj.stops.splice(pos, 0, op.stop);
      diff.push({
        field: `day_${targetDayNum}`,
        action: "added",
        summary: `Added "${op.stop.name}" to Day ${targetDayNum}.`,
      });
      break;
    }

    case "remove_stop": {
      if (!op.stopId) return fail("remove_stop requires stopId.");
      let removedStop: ItineraryStop | undefined;
      let removedDay = 0;
      for (const dayObj of next.itinerary) {
        if (op.day !== undefined && dayObj.day !== op.day) continue;
        const idx = dayObj.stops.findIndex((s) => s.id === op.stopId);
        if (idx !== -1) {
          [removedStop] = dayObj.stops.splice(idx, 1);
          removedDay = dayObj.day;
          break;
        }
      }
      if (!removedStop) return fail(`Stop "${op.stopId}" not found.`);
      diff.push({
        field: `day_${removedDay}`,
        action: "removed",
        summary: `Removed "${removedStop.name}" from Day ${removedDay}.`,
      });
      break;
    }

    case "replace_stop": {
      if (!op.stopId || !op.stop) return fail("replace_stop requires stopId and stop.");
      let replaced = false;
      let replacedDay = 0;
      let oldName = "";
      for (const dayObj of next.itinerary) {
        if (op.day !== undefined && dayObj.day !== op.day) continue;
        const idx = dayObj.stops.findIndex((s) => s.id === op.stopId);
        if (idx !== -1) {
          oldName = dayObj.stops[idx].name;
          dayObj.stops[idx] = op.stop;
          replaced = true;
          replacedDay = dayObj.day;
          break;
        }
      }
      if (!replaced) return fail(`Stop "${op.stopId}" not found.`);
      diff.push({
        field: `day_${replacedDay}`,
        action: "updated",
        summary: `Replaced "${oldName}" with "${op.stop.name}" on Day ${replacedDay}.`,
      });
      break;
    }

    case "move_stop": {
      if (!op.stopId || !op.targetDay) return fail("move_stop requires stopId and targetDay.");
      let movedStop: ItineraryStop | undefined;
      let fromDay = 0;
      for (const dayObj of next.itinerary) {
        const idx = dayObj.stops.findIndex((s) => s.id === op.stopId);
        if (idx !== -1) {
          [movedStop] = dayObj.stops.splice(idx, 1);
          fromDay = dayObj.day;
          break;
        }
      }
      if (!movedStop) return fail(`Stop "${op.stopId}" not found.`);

      let targetDayObj = next.itinerary.find((d) => d.day === op.targetDay);
      if (!targetDayObj) {
        targetDayObj = { day: op.targetDay, title: `Day ${op.targetDay}`, stops: [] };
        next.itinerary.push(targetDayObj);
        next.itinerary.sort((a, b) => a.day - b.day);
      }
      const pos =
        op.position !== undefined
          ? Math.max(0, Math.min(op.position, targetDayObj.stops.length))
          : targetDayObj.stops.length;
      targetDayObj.stops.splice(pos, 0, movedStop);
      diff.push({
        field: `day_${op.targetDay}`,
        action: "updated",
        summary: `Moved "${movedStop.name}" from Day ${fromDay} to Day ${op.targetDay}.`,
      });
      break;
    }

    case "reorder_day": {
      if (!op.day || !op.orderedStopIds) {
        return fail("reorder_day requires day and orderedStopIds.");
      }
      const dayObj = next.itinerary.find((d) => d.day === op.day);
      if (!dayObj) return fail(`Day ${op.day} not found.`);

      const byId = new Map(dayObj.stops.map((s) => [s.id, s]));
      const reordered: ItineraryStop[] = [];
      for (const id of op.orderedStopIds) {
        const found = byId.get(id);
        if (found) {
          reordered.push(found);
          byId.delete(id);
        }
      }
      for (const remaining of byId.values()) {
        reordered.push(remaining);
      }
      dayObj.stops = reordered;
      diff.push({
        field: `day_${op.day}`,
        action: "updated",
        summary: `Reordered stops on Day ${op.day}.`,
      });
      break;
    }
  }

  next.lastUpdated = new Date().toISOString();
  return {
    nextState: next,
    result: {
      applied: diff.length > 0,
      diff,
      dayCount: next.itinerary.length,
      totalStops: countTotalStops(next.itinerary),
    },
  };
}

/**
 * Deterministically recalculates budgetBreakdown from current TripState.
 */
export function recalculateTripBudget(state: TripState): TripState {
  const days = state.durationDays ?? (state.itinerary.length > 0 ? state.itinerary.length : null);
  if (!days) {
    return state;
  }

  const stopCosts = state.itinerary.flatMap((d) => d.stops.map((s) => s.estimatedCostPerPerson));
  const budgetResult = calculateBudget({
    durationDays: days,
    travellersCount: state.travellers?.count ?? 1,
    budgetPerPerson: state.budgetPerPerson,
    transport: state.transport ?? "train",
    totalDistanceKm: state.route?.totalDistanceKm ?? 0,
    pace: state.preferences.pace ?? "moderate",
    stopCostsPerPerson: stopCosts,
  });

  return {
    ...state,
    budgetBreakdown: budgetResult.breakdown,
    lastUpdated: new Date().toISOString(),
  };
}
