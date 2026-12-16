"use client";

import { Loader2, Mic, MicOff, Square, Volume2 } from "lucide-react";

export type MicState = "idle" | "listening" | "thinking" | "speaking" | "unsupported";

export function MicButton({
  state,
  compact = false,
  onClick,
  disabled,
}: {
  state: MicState;
  compact?: boolean;
  onClick: () => void;
  disabled?: boolean;
}) {
  const isListening = state === "listening";
  const isThinking = state === "thinking";
  const isSpeaking = state === "speaking";
  const isUnsupported = state === "unsupported";

  const label = isUnsupported
    ? "Voice unsupported in this browser"
    : isListening
      ? "Stop listening"
      : isThinking
        ? "Roam is thinking"
        : isSpeaking
          ? "Tap to interrupt Roam"
          : "Start voice input";

  const sizeClass = compact ? "h-14 w-14" : "h-28 w-28";
  const iconClass = compact ? "h-5 w-5" : "h-9 w-9";

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || isUnsupported || isThinking}
      aria-label={label}
      aria-pressed={isListening}
      title={label}
      className={`group relative flex ${sizeClass} shrink-0 items-center justify-center rounded-full transition duration-300 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-teal-600 disabled:cursor-not-allowed disabled:opacity-45 ${
        isListening
          ? "bg-gradient-to-br from-rose-400 via-rose-500 to-rose-600 text-white shadow-[0_14px_36px_-6px_rgba(225,29,72,0.45)]"
          : isSpeaking
            ? "bg-gradient-to-br from-amber-300 via-amber-400 to-teal-500 text-white shadow-[0_14px_36px_-6px_rgba(245,158,11,0.35)]"
            : isThinking
              ? "bg-gradient-to-br from-slate-100 to-slate-200 text-slate-500 shadow-inner"
              : "bg-gradient-to-br from-white via-teal-100/90 to-teal-400/80 text-teal-900 shadow-[0_18px_45px_-8px_rgba(13,148,136,0.35)] ring-1 ring-white/80 hover:scale-[1.03] hover:shadow-[0_22px_50px_-8px_rgba(13,148,136,0.45)]"
      }`}
    >
      {/* Soft luminous inner highlight */}
      <span
        className="pointer-events-none absolute inset-1 rounded-full bg-gradient-to-b from-white/70 via-white/10 to-transparent"
        aria-hidden="true"
      />

      {isListening && (
        <span
          className="motion-safe:animate-ping pointer-events-none absolute -inset-2 rounded-full bg-rose-400/25"
          aria-hidden="true"
        />
      )}

      <span className="relative z-10 flex items-center justify-center">
        {isUnsupported ? (
          <MicOff className={iconClass} aria-hidden="true" />
        ) : isThinking ? (
          <Loader2 className={`${iconClass} animate-spin`} aria-hidden="true" />
        ) : isSpeaking ? (
          <Volume2 className={iconClass} aria-hidden="true" />
        ) : isListening ? (
          <Square className={compact ? "h-4 w-4 fill-current" : "h-6 w-6 fill-current"} aria-hidden="true" />
        ) : (
          <Mic className={iconClass} aria-hidden="true" />
        )}
      </span>
    </button>
  );
}
