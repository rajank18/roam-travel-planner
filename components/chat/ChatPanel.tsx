"use client";

import { ArrowUp, Keyboard, LocateFixed, Volume2, VolumeX, WifiOff } from "lucide-react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { EmptyState } from "@/components/ui/EmptyState";
import {
  isSpeechRecognitionSupported,
  type RecognitionController,
  startSpeechRecognition,
} from "@/lib/voice/speechRecognition";
import {
  cancelSpeech,
  isSpeechSynthesisSupported,
  pickThinkingCue,
  speakText,
} from "@/lib/voice/speechSynthesis";
import { MessageList, type UiChatMessage } from "./MessageList";
import { MicButton, type MicState } from "./MicButton";

export function ChatPanel({
  messages,
  isThinking,
  isOffline,
  lastSpokenSummary,
  onSendMessage,
  onSetOriginCoords,
}: {
  messages: UiChatMessage[];
  isThinking: boolean;
  isOffline: boolean;
  lastSpokenSummary: string | null;
  onSendMessage: (text: string) => void;
  onSetOriginCoords?: (lat: number, lon: number) => void;
}) {
  const [input, setInput] = useState("");
  const browserVoiceSupported = useSyncExternalStore(
    () => () => undefined,
    () => isSpeechRecognitionSupported(),
    () => true,
  );
  const [voiceUnavailableOverride, setVoiceUnavailableOverride] = useState(false);
  const voiceSupported = browserVoiceSupported && !voiceUnavailableOverride;
  const [ttsEnabled, setTtsEnabled] = useState(true);
  const [liveVoiceMode, setLiveVoiceMode] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);

  const recognitionRef = useRef<RecognitionController | null>(null);
  const lastSpokenRef = useRef<string | null>(null);
  const latestTranscriptRef = useRef<string>("");
  const autoSubmitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const submittedForSessionRef = useRef<boolean>(false);
  const liveVoiceRef = useRef<boolean>(false);
  const isOfflineRef = useRef<boolean>(isOffline);

  useEffect(() => {
    liveVoiceRef.current = liveVoiceMode;
  }, [liveVoiceMode]);

  useEffect(() => {
    isOfflineRef.current = isOffline;
  }, [isOffline]);

  const clearAutoSubmitTimer = useCallback(() => {
    if (autoSubmitTimerRef.current) {
      clearTimeout(autoSubmitTimerRef.current);
      autoSubmitTimerRef.current = null;
    }
  }, []);

  const submitVoiceOrText = useCallback(
    (text: string, fromVoice: boolean) => {
      const trimmed = text.trim();
      if (!trimmed || isThinking) return;
      clearAutoSubmitTimer();
      submittedForSessionRef.current = true;
      recognitionRef.current?.stop();
      setIsListening(false);
      cancelSpeech();
      setIsSpeaking(false);
      setVoiceNotice(null);
      setInput("");
      latestTranscriptRef.current = "";

      // Speak a short contextual filler while thinking (never added to chat).
      if (fromVoice && ttsEnabled && isSpeechSynthesisSupported()) {
        const cue = pickThinkingCue(trimmed);
        if (cue) {
          void speakText(cue, {
            onStart: () => setIsSpeaking(true),
            onEnd: () => setIsSpeaking(false),
            onError: () => setIsSpeaking(false),
          });
        }
      }

      onSendMessage(trimmed);
    },
    [clearAutoSubmitTimer, isThinking, onSendMessage, ttsEnabled],
  );

  const beginListening = useCallback(() => {
    if (isOfflineRef.current || !voiceSupported) return;
    setVoiceNotice(null);
    latestTranscriptRef.current = "";
    submittedForSessionRef.current = false;
    recognitionRef.current?.abort();
    setIsListening(true);

    recognitionRef.current = startSpeechRecognition({
      onAudioStart: () => {
        setVoiceNotice("Live voice active — speak naturally...");
      },
      onResult: (data) => {
        latestTranscriptRef.current = data.transcript;
        setInput(data.transcript);
        setVoiceNotice(null);

        if (data.lowConfidence) {
          setVoiceNotice(`Heard "${data.transcript}" — edit or press Send.`);
          clearAutoSubmitTimer();
          return;
        }

        clearAutoSubmitTimer();
        if (data.isFinal && data.transcript.trim()) {
          autoSubmitTimerRef.current = setTimeout(() => {
            if (!submittedForSessionRef.current && latestTranscriptRef.current.trim()) {
              submitVoiceOrText(latestTranscriptRef.current, true);
            }
          }, 1400);
        }
      },
      onError: (code, msg) => {
        clearAutoSubmitTimer();
        setIsListening(false);
        if (code === "UNSUPPORTED") {
          setVoiceUnavailableOverride(true);
          setLiveVoiceMode(false);
        } else if (code === "PERMISSION_DENIED" || code === "AUDIO_CAPTURE" || code === "NETWORK") {
          setLiveVoiceMode(false);
        }
        setVoiceNotice(msg);
      },
      onEnd: () => {
        clearAutoSubmitTimer();
        setIsListening(false);
        const pending = latestTranscriptRef.current.trim();
        if (pending && !submittedForSessionRef.current) {
          submitVoiceOrText(pending, true);
        }
      },
    });
  }, [clearAutoSubmitTimer, submitVoiceOrText, voiceSupported]);

  // Speak the AI's final reply and automatically resume listening in live voice mode.
  useEffect(() => {
    if (!lastSpokenSummary || lastSpokenSummary === lastSpokenRef.current) {
      return;
    }
    lastSpokenRef.current = lastSpokenSummary;

    if (!ttsEnabled || !isSpeechSynthesisSupported()) {
      if (liveVoiceRef.current) {
        queueMicrotask(() => beginListening());
      }
      return;
    }

    void speakText(lastSpokenSummary, {
      onStart: () => setIsSpeaking(true),
      onEnd: () => {
        setIsSpeaking(false);
        if (liveVoiceRef.current && !isOfflineRef.current) {
          beginListening();
        }
      },
      onError: () => {
        setIsSpeaking(false);
        if (liveVoiceRef.current && !isOfflineRef.current) {
          beginListening();
        }
      },
    });
  }, [lastSpokenSummary, ttsEnabled, beginListening]);

  useEffect(() => {
    return () => {
      if (autoSubmitTimerRef.current) clearTimeout(autoSubmitTimerRef.current);
      recognitionRef.current?.abort();
      cancelSpeech();
    };
  }, []);

  const handleMicClick = () => {
    // Barge-in: if Roam is speaking, interrupt and immediately listen again.
    if (isSpeaking) {
      cancelSpeech();
      setIsSpeaking(false);
      setLiveVoiceMode(true);
      beginListening();
      return;
    }

    // If currently listening or live mode is active, stop live voice loop.
    if (isListening || liveVoiceMode) {
      clearAutoSubmitTimer();
      setLiveVoiceMode(false);
      recognitionRef.current?.stop();
      setIsListening(false);
      const pending = latestTranscriptRef.current.trim();
      if (pending && !submittedForSessionRef.current) {
        submitVoiceOrText(pending, true);
      }
      return;
    }

    // One click starts hands-free continuous voice mode.
    setLiveVoiceMode(true);
    beginListening();
  };

  const micState: MicState = !voiceSupported
    ? "unsupported"
    : isThinking
      ? "thinking"
      : isListening
        ? "listening"
        : isSpeaking
          ? "speaking"
          : "idle";

  const hasMessages = messages.length > 0;
  const voiceHeadline = !voiceSupported
    ? "Voice unavailable in this browser"
    : isListening
      ? "Listening... (live mode)"
      : isThinking
        ? "Planning your trip..."
        : isSpeaking
          ? "Speaking — tap to interrupt"
          : liveVoiceMode
            ? "Live voice ready..."
            : "Tap once for live voice";

  return (
    <section aria-label="Roam Voice and Text Assistant" className="flex h-full flex-col justify-between">
      {/* Top Bar: Brand + Quiet Controls */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-slate-900">Roam</h1>
          <p className="text-[11px] text-slate-500">Voice travel planner</p>
        </div>

        <div className="flex items-center gap-1">
          {onSetOriginCoords && (
            <button
              type="button"
              onClick={() => {
                if (typeof navigator === "undefined" || !navigator.geolocation) {
                  setVoiceNotice("Geolocation is not supported in this browser.");
                  return;
                }
                setVoiceNotice("Getting your current location...");
                navigator.geolocation.getCurrentPosition(
                  (pos) => {
                    onSetOriginCoords(pos.coords.latitude, pos.coords.longitude);
                    setVoiceNotice("Origin updated to your current GPS location.");
                  },
                  () => {
                    setVoiceNotice("Location permission denied. Type your city or area instead.");
                  },
                  { timeout: 6000 },
                );
              }}
              aria-label="Use my current location"
              title="Use my current GPS location as origin"
              className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs text-slate-600 transition hover:bg-white/80 hover:text-slate-900"
            >
              <LocateFixed className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
              <span>Use GPS</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              if (ttsEnabled) {
                cancelSpeech();
                setIsSpeaking(false);
              }
              setTtsEnabled((prev) => !prev);
            }}
            aria-label={ttsEnabled ? "Mute voice replies" : "Enable voice replies"}
            aria-pressed={ttsEnabled}
            className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs text-slate-600 transition hover:bg-white/80 hover:text-slate-900"
          >
            {ttsEnabled ? (
              <>
                <Volume2 className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                <span>Voice on</span>
              </>
            ) : (
              <>
                <VolumeX className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                <span>Muted</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Hero Voice Stage */}
      <div
        className={`flex flex-col items-center text-center transition-all ${
          hasMessages ? "py-3" : "my-auto py-6"
        }`}
      >
        {!hasMessages && (
          <h2 className="mb-6 max-w-xs text-2xl font-medium tracking-tight text-slate-900 sm:text-3xl">
            Plan your next trip with just{" "}
            <span className="font-serif italic text-teal-700">your voice.</span>
          </h2>
        )}

        <MicButton
          state={micState}
          compact={hasMessages}
          onClick={handleMicClick}
          disabled={isOffline}
        />

        <p className="mt-3 text-xs font-medium text-slate-600">{voiceHeadline}</p>

        <div className="mt-2 flex h-4 items-center justify-center gap-1" aria-hidden="true">
          {[3, 6, 10, 14, 8, 12, 5, 3].map((h, i) => (
            <span
              key={i}
              style={{ height: `${isListening ? Math.min(16, h + 3) : h}px` }}
              className={`w-0.5 rounded-full transition-all ${
                isListening
                  ? "bg-rose-500 motion-safe:animate-pulse"
                  : isSpeaking
                    ? "bg-teal-600 motion-safe:animate-pulse"
                    : "bg-teal-600/35"
              }`}
            />
          ))}
        </div>

        {isListening && input && (
          <p className="mt-2 max-w-xs text-xs text-slate-600 italic">&ldquo;{input}&rdquo;</p>
        )}
      </div>

      {isOffline && (
        <div
          role="alert"
          className="mb-2 flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-50 px-3 py-2 text-xs text-amber-800"
        >
          <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Offline — saved trip is available; AI updates resume when reconnected.</span>
        </div>
      )}

      {voiceNotice && (
        <div
          role="status"
          className="mb-2 rounded-xl border border-slate-200/80 bg-white/90 px-3 py-2 text-xs text-slate-600"
        >
          {voiceNotice}
        </div>
      )}

      {/* Secondary Transcript */}
      <div className={`flex min-h-0 flex-col ${hasMessages ? "flex-1" : ""}`}>
        {!hasMessages ? (
          <EmptyState onSelectPrompt={(p) => submitVoiceOrText(p, false)} />
        ) : (
          <MessageList
            messages={messages}
            isThinking={isThinking}
            onSelectFollowUp={(q) => submitVoiceOrText(q, false)}
          />
        )}
      </div>

      {/* Floating Pill Text Fallback (selective glassmorphism) */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setLiveVoiceMode(false);
          submitVoiceOrText(input, false);
        }}
        className="mt-3 flex items-center gap-2 rounded-full border border-white/80 bg-white/75 px-3.5 py-1.5 shadow-[0_10px_30px_-8px_rgba(15,23,42,0.1)] backdrop-blur-lg focus-within:border-teal-500/60"
      >
        <Keyboard className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
        <label htmlFor="roam-chat-input" className="sr-only">
          Ask Roam to plan or modify your trip
        </label>
        <input
          id="roam-chat-input"
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          maxLength={1000}
          placeholder={
            voiceSupported
              ? "Or type a message..."
              : "Type your trip request (voice unavailable in this browser)"
          }
          className="h-9 flex-1 bg-transparent text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none"
        />

        <button
          type="submit"
          disabled={!input.trim() || isThinking || isOffline}
          aria-label="Send message"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-teal-700 text-white transition hover:bg-teal-600 disabled:cursor-not-allowed disabled:opacity-30"
        >
          <ArrowUp className="h-4 w-4" aria-hidden="true" />
        </button>
      </form>
    </section>
  );
}
