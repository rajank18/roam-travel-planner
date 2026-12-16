"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChatPanel } from "@/components/chat/ChatPanel";
import type { UiChatMessage } from "@/components/chat/MessageList";
import { DashboardTabs } from "@/components/dashboard/DashboardTabs";
import { LeftNavRail } from "@/components/trips/LeftNavRail";
import { SavedTripsDrawer } from "@/components/trips/SavedTripsDrawer";
import { downloadTripPdf } from "@/lib/export/tripPdf";
import { createEmptyTripState } from "@/lib/state/defaults";
import {
  decodeTripSharePayload,
  deleteTripFromStorage,
  loadActiveTrip,
  loadSavedTrips,
  saveTripToStorage,
  subscribeToTripStorageChanges,
} from "@/lib/state/storage";
import { applyItineraryPatch, recalculateTripBudget } from "@/lib/state/tripReducer";
import type { AgentResponse, ApiError } from "@/lib/types/api";
import type { TripState } from "@/lib/types/trip";
import { stripMarkdownForSpeech } from "@/lib/voice/speechSynthesis";

export default function RoamHomePage() {
  const [tripState, setTripState] = useState<TripState>(() =>
    createEmptyTripState("draft", "1970-01-01T00:00:00.000Z"),
  );
  const [messages, setMessages] = useState<UiChatMessage[]>([]);
  const [isThinking, setIsThinking] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [lastSpokenSummary, setLastSpokenSummary] = useState<string | null>(null);
  const [savedTrips, setSavedTrips] = useState<TripState[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const latestRequestIdRef = useRef<string>("");

  const flashStatus = useCallback((msg: string) => {
    setStatusMessage(msg);
    setTimeout(() => {
      setStatusMessage((curr) => (curr === msg ? null : curr));
    }, 3500);
  }, []);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      const hash = window.location.hash;
      if (hash.startsWith("#trip=")) {
        const encoded = hash.slice("#trip=".length);
        const decoded = decodeTripSharePayload(encoded);
        if (decoded) {
          setTripState(decoded);
          flashStatus("Loaded shared trip");
        }
      } else {
        setTripState(loadActiveTrip());
      }
      setSavedTrips(loadSavedTrips());
    });
    return () => {
      cancelled = true;
    };
  }, [flashStatus]);

  useEffect(() => {
    const updateOnline = () => setIsOffline(!navigator.onLine);
    updateOnline();
    window.addEventListener("online", updateOnline);
    window.addEventListener("offline", updateOnline);
    return () => {
      window.removeEventListener("online", updateOnline);
      window.removeEventListener("offline", updateOnline);
    };
  }, []);

  useEffect(() => {
    return subscribeToTripStorageChanges(tripState.id, (externalTrip) => {
      setTripState(externalTrip);
      setSavedTrips(loadSavedTrips());
      flashStatus("Synced update from another tab");
    });
  }, [tripState.id, flashStatus]);

  const handleSendMessage = async (text: string) => {
    const requestId =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `req-${Date.now()}`;
    latestRequestIdRef.current = requestId;

    const userMsg: UiChatMessage = {
      id: `u-${requestId}`,
      role: "user",
      content: text,
    };

    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    setIsThinking(true);

    try {
      const historyPayload = nextMessages.slice(-6).map((m) => ({
        role: m.role,
        content: m.content.slice(0, 1200),
      }));

      const res = await fetch("/api/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestId,
          message: text,
          tripState,
          history: historyPayload.slice(0, -1),
        }),
      });

      if (latestRequestIdRef.current !== requestId) {
        return;
      }

      if (!res.ok) {
        const errBody = (await res.json().catch(() => null)) as ApiError | null;
        const msg =
          errBody?.error?.message ??
          (res.status === 429
            ? "Too many requests right now. Please wait a few seconds."
            : "Something went wrong while planning your trip.");

        setMessages((prev) => [
          ...prev,
          { id: `a-${requestId}`, role: "assistant", content: msg },
        ]);
        setLastSpokenSummary(msg);
        return;
      }

      const data = (await res.json()) as AgentResponse;
      if (latestRequestIdRef.current !== requestId) {
        return;
      }

      setTripState(data.tripState);
      saveTripToStorage(data.tripState);
      setSavedTrips(loadSavedTrips());
      setLastSpokenSummary(stripMarkdownForSpeech(data.reply));

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${requestId}`,
          role: "assistant",
          content: data.reply,
          diff: data.diff,
          toolTrace: data.toolTrace,
          followUpQuestions: data.followUpQuestions,
          warnings: data.warnings,
        },
      ]);
    } catch {
      if (latestRequestIdRef.current !== requestId) return;
      const errMsg = "Network error while contacting Roam. Your local trip is safe.";
      setMessages((prev) => [
        ...prev,
        { id: `a-${requestId}`, role: "assistant", content: errMsg },
      ]);
      setLastSpokenSummary(errMsg);
    } finally {
      if (latestRequestIdRef.current === requestId) {
        setIsThinking(false);
      }
    }
  };

  const handleRemoveStop = (day: number, stopId: string) => {
    const { nextState, result } = applyItineraryPatch(tripState, {
      operation: "remove_stop",
      day,
      stopId,
    });
    if (!result.applied) return;
    const withBudget = recalculateTripBudget({
      ...nextState,
      lastDiff: result.diff,
    });
    setTripState(withBudget);
    saveTripToStorage(withBudget);
    setSavedTrips(loadSavedTrips());
    flashStatus(result.diff[0]?.summary ?? "Removed stop");
  };

  const handleSaveTrip = () => {
    const res = saveTripToStorage(tripState);
    if (res.ok) {
      setSavedTrips(loadSavedTrips());
      flashStatus("Trip saved");
    } else {
      flashStatus(res.error ?? "Save failed");
    }
  };

  const handleNewTrip = () => {
    const fresh = createEmptyTripState();
    setTripState(fresh);
    setMessages([]);
    setLastSpokenSummary(null);
    window.history.replaceState(null, "", window.location.pathname);
    flashStatus("Started new trip");
  };

  const handleExportPdf = () => {
    downloadTripPdf(tripState);
    flashStatus("Downloaded trip PDF");
  };

  const handleSetOriginCoords = (lat: number, lon: number) => {
    const nextTrip: TripState = {
      ...tripState,
      origin: {
        name: "Current GPS Location",
        lat,
        lon,
        verified: true,
      },
      lastDiff: [
        {
          field: "origin",
          action: tripState.origin ? "updated" : "added",
          summary: "Origin set to your current GPS location.",
        },
      ],
      lastUpdated: new Date().toISOString(),
    };
    setTripState(nextTrip);
    saveTripToStorage(nextTrip);
    setSavedTrips(loadSavedTrips());
    flashStatus("Origin set to GPS location");
  };

  return (
    <div className="relative flex min-h-screen flex-col overflow-x-hidden bg-gradient-to-b from-[#f3f8f9] via-[#e8f1f3] to-[#ddeae9] lg:flex-row">
      {/* Subtle misty coastal horizon glow */}
      <div
        className="pointer-events-none fixed -top-24 left-1/4 h-96 w-96 rounded-full bg-white/70 blur-3xl"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none fixed right-0 bottom-0 h-[26rem] w-[34rem] rounded-full bg-teal-200/35 blur-3xl"
        aria-hidden="true"
      />
      <LeftNavRail
        savedCount={savedTrips.length}
        onNewTrip={handleNewTrip}
        onSaveTrip={handleSaveTrip}
        onOpenSaved={() => setDrawerOpen(true)}
        onExportPdf={handleExportPdf}
      />

      <main className="relative mx-auto grid w-full max-w-7xl flex-1 grid-cols-1 gap-6 p-4 sm:p-6 lg:grid-cols-12 lg:p-8">
        {statusMessage && (
          <div
            role="status"
            className="fixed right-6 bottom-6 z-40 rounded-full bg-slate-900 px-4 py-2 text-xs font-medium text-white shadow-lg"
          >
            {statusMessage}
          </div>
        )}

        <div className="h-[540px] lg:col-span-5 lg:h-[calc(100vh-4rem)]">
          <ChatPanel
            messages={messages}
            isThinking={isThinking}
            isOffline={isOffline}
            lastSpokenSummary={lastSpokenSummary}
            onSendMessage={handleSendMessage}
            onSetOriginCoords={handleSetOriginCoords}
          />
        </div>

        <div className="min-h-[500px] lg:col-span-7 lg:h-[calc(100vh-4rem)]">
          <DashboardTabs
            trip={tripState}
            isUpdating={isThinking}
            onRemoveStop={handleRemoveStop}
            onExportPdf={handleExportPdf}
          />
        </div>
      </main>

      <SavedTripsDrawer
        isOpen={drawerOpen}
        trips={savedTrips}
        activeTripId={tripState.id}
        onClose={() => setDrawerOpen(false)}
        onSelectTrip={(selected) => {
          setTripState(selected);
          saveTripToStorage(selected);
          flashStatus("Loaded trip");
        }}
        onDeleteTrip={(id) => {
          const remaining = deleteTripFromStorage(id);
          setSavedTrips(remaining);
          flashStatus("Deleted saved trip");
        }}
      />
    </div>
  );
}
