import { LlmProviderError, type LlmMessage, type LlmToolCall } from "@/lib/providers/llm";
import type { FallbackLlmClient } from "@/lib/providers/fallback";
import { parseFinalAgentOutput } from "@/lib/providers/parser";
import {
  applyItineraryPatch,
  applyTripStatePatch,
  recalculateTripBudget,
} from "@/lib/state/tripReducer";
import { AGENT_TOOL_DEFINITIONS, isKnownToolName } from "@/lib/tools";
import { calculateBudget } from "@/lib/tools/budget";
import { searchPlaces } from "@/lib/tools/places";
import { getRoute } from "@/lib/tools/route";
import type { AgentResponse, ChatTurn, ToolTraceItem } from "@/lib/types/api";
import {
  CalculateBudgetInputSchema,
  GetRouteInputSchema,
  SearchPlacesInputSchema,
  UpdateItineraryInputSchema,
  UpdateTripStateInputSchema,
} from "@/lib/types/tools";
import type { TripDiffEntry, TripState } from "@/lib/types/trip";
import { ROAM_SYSTEM_PROMPT, serializeTripStateForPrompt } from "./prompt";
import { logStructured, wrapUntrustedToolData, wrapUntrustedUserInput } from "./sanitize";

export const MAX_AGENT_ITERATIONS = 8;

export interface AgentLoopDependencies {
  llmClient: FallbackLlmClient;
}

function collectWaypointsFromState(state: TripState): Array<{ name: string; lat: number; lon: number }> {
  const waypoints: Array<{ name: string; lat: number; lon: number }> = [];
  if (state.origin?.lat !== undefined && state.origin?.lon !== undefined) {
    waypoints.push({ name: state.origin.name, lat: state.origin.lat, lon: state.origin.lon });
  }
  const stops = state.itinerary.flatMap((d) => d.stops);
  if (stops.length > 0) {
    for (const s of stops) {
      waypoints.push({ name: s.name, lat: s.lat, lon: s.lon });
    }
  } else if (state.destination?.lat !== undefined && state.destination?.lon !== undefined) {
    waypoints.push({
      name: state.destination.name,
      lat: state.destination.lat,
      lon: state.destination.lon,
    });
  }
  return waypoints.slice(0, 25);
}

async function executeSingleTool(
  call: LlmToolCall,
  workingState: TripState,
): Promise<{
  output: unknown;
  nextState: TripState;
  diffs: TripDiffEntry[];
  warning?: string;
  cached?: boolean;
  ok: boolean;
}> {
  if (!isKnownToolName(call.name)) {
    return {
      output: { error: `Unknown tool "${call.name}". Available tools: searchPlaces, getRoute, calculateBudget, updateTripState, updateItinerary.` },
      nextState: workingState,
      diffs: [],
      ok: false,
    };
  }

  switch (call.name) {
    case "searchPlaces": {
      const parsed = SearchPlacesInputSchema.safeParse(call.arguments);
      if (!parsed.success) {
        return {
          output: { error: `Invalid searchPlaces args: ${parsed.error.issues[0]?.message ?? "schema error"}` },
          nextState: workingState,
          diffs: [],
          ok: false,
        };
      }
      const res = await searchPlaces(parsed.data);
      return {
        output: res,
        nextState: workingState,
        diffs: [],
        warning: res.warning,
        cached: res.cached,
        ok: true,
      };
    }

    case "getRoute": {
      const parsed = GetRouteInputSchema.safeParse(call.arguments);
      if (!parsed.success) {
        return {
          output: { error: `Invalid getRoute args: ${parsed.error.issues[0]?.message ?? "schema error"}` },
          nextState: workingState,
          diffs: [],
          ok: false,
        };
      }
      const res = await getRoute(parsed.data);
      const nextState: TripState = {
        ...workingState,
        route: {
          legs: res.legs,
          totalDistanceKm: res.totalDistanceKm,
          totalDurationMinutes: res.totalDurationMinutes,
          source: res.source,
          geometry: res.geometry,
        },
        lastUpdated: new Date().toISOString(),
      };
      return {
        output: res,
        nextState,
        diffs: [],
        warning: res.warning,
        cached: res.cached,
        ok: true,
      };
    }

    case "calculateBudget": {
      const parsed = CalculateBudgetInputSchema.safeParse(call.arguments);
      if (!parsed.success) {
        return {
          output: { error: `Invalid calculateBudget args: ${parsed.error.issues[0]?.message ?? "schema error"}` },
          nextState: workingState,
          diffs: [],
          ok: false,
        };
      }
      const res = calculateBudget(parsed.data);
      const nextState: TripState = {
        ...workingState,
        budgetBreakdown: res.breakdown,
        lastUpdated: new Date().toISOString(),
      };
      return {
        output: res,
        nextState,
        diffs: [],
        ok: true,
      };
    }

    case "updateTripState": {
      const parsed = UpdateTripStateInputSchema.safeParse(call.arguments);
      if (!parsed.success) {
        return {
          output: { error: `Invalid updateTripState args: ${parsed.error.issues[0]?.message ?? "schema error"}` },
          nextState: workingState,
          diffs: [],
          ok: false,
        };
      }
      const { nextState, result } = applyTripStatePatch(workingState, parsed.data);
      return {
        output: result,
        nextState,
        diffs: result.diff,
        ok: true,
      };
    }

    case "updateItinerary": {
      const parsed = UpdateItineraryInputSchema.safeParse(call.arguments);
      if (!parsed.success) {
        return {
          output: { error: `Invalid updateItinerary args: ${parsed.error.issues[0]?.message ?? "schema error"}` },
          nextState: workingState,
          diffs: [],
          ok: false,
        };
      }
      const { nextState, result } = applyItineraryPatch(workingState, parsed.data);
      return {
        output: result,
        nextState,
        diffs: result.diff,
        ok: result.applied,
      };
    }
  }
}

export async function runAgentLoop(
  params: {
    requestId: string;
    message: string;
    tripState: TripState;
    history: ChatTurn[];
  },
  deps: AgentLoopDependencies,
): Promise<AgentResponse> {
  const { requestId, message, history } = params;
  let workingState = structuredClone(params.tripState);
  const allDiffs: TripDiffEntry[] = [];
  const toolTrace: ToolTraceItem[] = [];
  const warnings = new Set<string>();
  let stateMutated = false;
  let routeUpdatedInTurn = false;
  let budgetUpdatedInTurn = false;
  const discoveredImages = new Map<string, string>();

  const messages: LlmMessage[] = [
    { role: "system", content: ROAM_SYSTEM_PROMPT },
    { role: "system", content: serializeTripStateForPrompt(workingState) },
    ...history.slice(-12).map((h) => ({
      role: h.role,
      content: h.role === "user" ? wrapUntrustedUserInput(h.content) : h.content,
    })),
    { role: "user", content: wrapUntrustedUserInput(message) },
  ];

  let repairAttempted = false;

  for (let iteration = 0; iteration < MAX_AGENT_ITERATIONS; iteration++) {
    let llmResult;
    try {
      llmResult = await deps.llmClient.generate({
        messages,
        tools: AGENT_TOOL_DEFINITIONS,
        temperature: 0.2,
        maxTokens: 1200,
        timeoutMs: 20000,
      });
    } catch (err) {
      const isRateLimit = err instanceof LlmProviderError && err.code === "RATE_LIMITED";
      const isNoKey = err instanceof LlmProviderError && err.code === "NO_PROVIDER_CONFIGURED";
      logStructured("error", "agent_llm_failure", {
        requestId,
        code: err instanceof LlmProviderError ? err.code : "UNKNOWN",
      });

      const reply = isNoKey
        ? "No AI provider key is configured on the server yet. Add GEMINI_API_KEY, GROQ_API_KEY, or OPENROUTER_API_KEY to .env.local."
        : isRateLimit
          ? "Roam's free AI models are momentarily busy. Please wait a few seconds and try again — your current trip is safely saved."
          : "I had trouble reaching the AI service right now. Your existing trip is unchanged; please try again.";

      return {
        requestId,
        reply,
        spokenSummary: reply,
        tripState: workingState,
        diff: allDiffs,
        toolTrace,
        followUpQuestions: [],
        status: isRateLimit ? "rate_limited" : "error",
        warnings: [...warnings],
      };
    }

    for (const w of llmResult.warnings) {
      warnings.add(w);
    }

    const response = llmResult.response;

    if (response.toolCalls.length > 0) {
      messages.push({
        role: "assistant",
        content: response.content,
        toolCalls: response.toolCalls,
      });

      const isReadOnlyTool = (name: string) =>
        name === "searchPlaces" || name === "getRoute" || name === "calculateBudget";

      // Run independent read-only tools concurrently; apply state mutations sequentially.
      const readOnlyCalls = response.toolCalls.filter((c) => isReadOnlyTool(c.name));
      const mutatingCalls = response.toolCalls.filter((c) => !isReadOnlyTool(c.name));

      const precomputedReadOnly = new Map<
        string,
        { ok: boolean; output: unknown; nextState: TripState; diffs: TripDiffEntry[]; warning?: string; cached?: boolean; durationMs: number }
      >();

      if (readOnlyCalls.length > 1) {
        await Promise.all(
          readOnlyCalls.map(async (call) => {
            const start = Date.now();
            try {
              const exec = await executeSingleTool(call, workingState);
              precomputedReadOnly.set(call.id, { ...exec, durationMs: Date.now() - start });
            } catch (toolErr) {
              precomputedReadOnly.set(call.id, {
                ok: false,
                output: { error: toolErr instanceof Error ? toolErr.message : "Tool execution failed" },
                nextState: workingState,
                diffs: [],
                durationMs: Date.now() - start,
              });
            }
          }),
        );
      }

      for (const call of [...readOnlyCalls, ...mutatingCalls]) {
        const start = Date.now();
        try {
          const pre = precomputedReadOnly.get(call.id);
          const exec = pre ?? (await executeSingleTool(call, workingState));
          const durationMs = pre ? pre.durationMs : Date.now() - start;

          if (call.name === "getRoute" && exec.ok && exec.nextState.route) {
            workingState = { ...workingState, route: exec.nextState.route, lastUpdated: exec.nextState.lastUpdated };
            routeUpdatedInTurn = true;
          } else if (call.name === "calculateBudget" && exec.ok && exec.nextState.budgetBreakdown) {
            workingState = {
              ...workingState,
              budgetBreakdown: exec.nextState.budgetBreakdown,
              lastUpdated: exec.nextState.lastUpdated,
            };
            budgetUpdatedInTurn = true;
          } else if (!pre) {
            workingState = exec.nextState;
          }

          if (exec.diffs.length > 0) {
            allDiffs.push(...exec.diffs);
            stateMutated = true;
          }
          if (call.name === "searchPlaces" && exec.ok) {
            const out = exec.output as { places?: Array<{ name?: string; imageUrl?: string }> };
            for (const p of out.places ?? []) {
              if (p.name && p.imageUrl) {
                discoveredImages.set(p.name.toLowerCase(), p.imageUrl);
              }
            }
          }
          if (workingState.destination && !workingState.destination.imageUrl) {
            const destKey = workingState.destination.name.toLowerCase();
            const matched =
              discoveredImages.get(destKey) ??
              Array.from(discoveredImages.entries()).find(([k]) => destKey.includes(k) || k.includes(destKey))?.[1] ??
              Array.from(discoveredImages.values())[0];
            if (matched) {
              workingState.destination = { ...workingState.destination, imageUrl: matched };
            }
          }
          if (exec.warning) warnings.add(exec.warning);

          toolTrace.push({
            tool: call.name,
            ok: exec.ok,
            cached: exec.cached,
            durationMs,
          });

          messages.push({
            role: "tool",
            toolCallId: call.id,
            toolName: call.name,
            content: wrapUntrustedToolData(call.name, exec.output),
          });
        } catch (toolErr) {
          toolTrace.push({
            tool: call.name,
            ok: false,
            durationMs: Date.now() - start,
          });
          messages.push({
            role: "tool",
            toolCallId: call.id,
            toolName: call.name,
            content: wrapUntrustedToolData(call.name, {
              error: toolErr instanceof Error ? toolErr.message : "Tool execution failed",
            }),
          });
        }
      }
      continue;
    }

    const parsed = parseFinalAgentOutput(response.content);
    if (!parsed.output && !repairAttempted) {
      repairAttempted = true;
      messages.push({ role: "assistant", content: response.content });
      messages.push({
        role: "user",
        content:
          'Your previous response was empty or malformed JSON. Reply ONLY with valid JSON: {"reply":"...","spokenSummary":"...","followUpQuestions":[]}.',
      });
      continue;
    }

    // Ensure route & budget stay synchronized if itinerary or trip params changed.
    if (stateMutated && !routeUpdatedInTurn) {
      const waypoints = collectWaypointsFromState(workingState);
      if (waypoints.length >= 2) {
        const routeRes = await getRoute({ waypoints, mode: "driving" });
        workingState.route = {
          legs: routeRes.legs,
          totalDistanceKm: routeRes.totalDistanceKm,
          totalDurationMinutes: routeRes.totalDurationMinutes,
          source: routeRes.source,
          geometry: routeRes.geometry,
        };
        if (routeRes.warning) warnings.add(routeRes.warning);
      }
    }
    if (stateMutated && !budgetUpdatedInTurn) {
      workingState = recalculateTripBudget(workingState);
    }

    workingState.lastDiff = allDiffs;

    const finalOutput = parsed.output ?? {
      reply:
        allDiffs.length > 0
          ? `Updated your trip: ${allDiffs.map((d) => d.summary).join(" ")}`
          : "I couldn't format a full response just now, but your trip state is safe. Could you rephrase what you'd like to change?",
      spokenSummary:
        allDiffs.length > 0
          ? "I've updated your trip."
          : "Could you rephrase that?",
      followUpQuestions: [],
    };

    return {
      requestId,
      reply: finalOutput.reply,
      spokenSummary: finalOutput.spokenSummary,
      tripState: workingState,
      diff: allDiffs,
      toolTrace,
      followUpQuestions: finalOutput.followUpQuestions,
      status: warnings.size > 0 ? "partial" : "ok",
      warnings: [...warnings],
    };
  }

  // Hit MAX_AGENT_ITERATIONS: sync route/budget and force one final text-only synthesis turn (no tools).
  if (stateMutated && !routeUpdatedInTurn) {
    const waypoints = collectWaypointsFromState(workingState);
    if (waypoints.length >= 2) {
      const routeRes = await getRoute({ waypoints, mode: "driving" });
      workingState.route = {
        legs: routeRes.legs,
        totalDistanceKm: routeRes.totalDistanceKm,
        totalDurationMinutes: routeRes.totalDurationMinutes,
        source: routeRes.source,
        geometry: routeRes.geometry,
      };
      if (routeRes.warning) warnings.add(routeRes.warning);
    }
  }
  if (stateMutated && !budgetUpdatedInTurn) {
    workingState = recalculateTripBudget(workingState);
  }
  workingState.lastDiff = allDiffs;

  try {
    messages.push({
      role: "user",
      content:
        'Summarize what you found and updated so far. Reply ONLY with valid JSON: {"reply":"...","spokenSummary":"...","followUpQuestions":[]}.',
    });
    const finalTurn = await deps.llmClient.generate({
      messages,
      temperature: 0.2,
      maxTokens: 900,
      timeoutMs: 20000,
    });
    const parsedFinal = parseFinalAgentOutput(finalTurn.response.content);
    if (parsedFinal.output) {
      return {
        requestId,
        reply: parsedFinal.output.reply,
        spokenSummary: parsedFinal.output.spokenSummary,
        tripState: workingState,
        diff: allDiffs,
        toolTrace,
        followUpQuestions: parsedFinal.output.followUpQuestions,
        status: warnings.size > 0 ? "partial" : "ok",
        warnings: [...warnings],
      };
    }
  } catch {
    // Fall through to deterministic summary below if final synthesis fails.
  }

  warnings.add("Reached maximum tool iterations for this turn.");

  const summaryReply =
    allDiffs.length > 0
      ? `I applied your updates (${allDiffs.map((d) => d.summary).join(" ")}). Let me know what you'd like to adjust next.`
      : "I needed more steps to finish that request. Could you break it into a smaller change?";

  return {
    requestId,
    reply: summaryReply,
    spokenSummary: allDiffs.length > 0 ? "I've applied those updates to your trip." : summaryReply,
    tripState: workingState,
    diff: allDiffs,
    toolTrace,
    followUpQuestions: [],
    status: "partial",
    warnings: [...warnings],
  };
}
