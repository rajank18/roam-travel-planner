export interface SpeechRecognitionResultData {
  transcript: string;
  interimTranscript: string;
  finalTranscript: string;
  confidence: number;
  isFinal: boolean;
  lowConfidence: boolean;
}

export type VoiceErrorCode =
  | "UNSUPPORTED"
  | "PERMISSION_DENIED"
  | "NO_SPEECH"
  | "AUDIO_CAPTURE"
  | "NETWORK"
  | "LANGUAGE_NOT_SUPPORTED"
  | "ABORTED"
  | "UNKNOWN";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionInstanceLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onaudiostart: (() => void) | null;
  onspeechstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstanceLike;

function getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === "undefined") {
    return null;
  }
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function isSpeechRecognitionSupported(): boolean {
  return getSpeechRecognitionConstructor() !== null;
}

export function mapSpeechError(errorCode: string): { code: VoiceErrorCode; message: string } {
  switch (errorCode) {
    case "not-allowed":
    case "service-not-allowed":
      return {
        code: "PERMISSION_DENIED",
        message: "Microphone permission was denied. Allow mic access in browser settings or type below.",
      };
    case "audio-capture":
      return {
        code: "AUDIO_CAPTURE",
        message: "No working microphone detected. Check your Windows/browser mic input or type below.",
      };
    case "no-speech":
      return {
        code: "NO_SPEECH",
        message: "No speech heard. Tap the mic and speak clearly, or type below.",
      };
    case "network":
      return {
        code: "NETWORK",
        message:
          "Browser speech service is unreachable (common in Brave/firewalled Chrome). Type your message below.",
      };
    case "language-not-supported":
      return {
        code: "LANGUAGE_NOT_SUPPORTED",
        message: "Speech language is unsupported in this browser.",
      };
    case "aborted":
      return {
        code: "ABORTED",
        message: "Voice recording was cancelled.",
      };
    default:
      return {
        code: "UNKNOWN",
        message: `Voice input stopped (${errorCode || "unknown"}). Type your message below.`,
      };
  }
}

export interface RecognitionController {
  stop: () => void;
  abort: () => void;
}

export function startSpeechRecognition(callbacks: {
  lang?: string;
  onAudioStart?: () => void;
  onResult: (data: SpeechRecognitionResultData) => void;
  onError: (code: VoiceErrorCode, message: string) => void;
  onEnd: () => void;
}): RecognitionController | null {
  const Ctor = getSpeechRecognitionConstructor();
  if (!Ctor) {
    callbacks.onError(
      "UNSUPPORTED",
      "Voice input is not supported in this browser. Use the text box below.",
    );
    return null;
  }

  const recognition = new Ctor();
  recognition.lang = callbacks.lang ?? "en-US";
  recognition.interimResults = true;
  recognition.continuous = true;
  recognition.maxAlternatives = 1;

  const startedAt = Date.now();
  let hadError = false;
  let hadResult = false;
  let manuallyStopped = false;
  let finished = false;

  const finish = () => {
    if (!finished) {
      finished = true;
      callbacks.onEnd();
    }
  };

  recognition.onaudiostart = () => {
    callbacks.onAudioStart?.();
  };

  recognition.onresult = (event) => {
    hadResult = true;
    let finalTranscript = "";
    let interimTranscript = "";
    let lastConfidence = 1;
    let lastIsFinal = false;

    for (let i = 0; i < event.results.length; i++) {
      const result = event.results[i];
      const alt = result[0];
      const chunk = (alt?.transcript ?? "").trim();
      if (!chunk) continue;

      if (result.isFinal) {
        finalTranscript = finalTranscript ? `${finalTranscript} ${chunk}` : chunk;
        lastConfidence = typeof alt?.confidence === "number" ? alt.confidence : 1;
        lastIsFinal = true;
      } else {
        interimTranscript = interimTranscript ? `${interimTranscript} ${chunk}` : chunk;
        lastIsFinal = false;
      }
    }

    const transcript = [finalTranscript, interimTranscript].filter(Boolean).join(" ").trim();
    if (!transcript) return;

    callbacks.onResult({
      transcript,
      interimTranscript,
      finalTranscript,
      confidence: lastConfidence,
      isFinal: lastIsFinal,
      lowConfidence: lastIsFinal && lastConfidence > 0 && lastConfidence < 0.45,
    });
  };

  recognition.onerror = (event) => {
    hadError = true;
    const mapped = mapSpeechError(event.error);
    if (!manuallyStopped && mapped.message) {
      callbacks.onError(mapped.code, mapped.message);
    }
    finish();
  };

  recognition.onend = () => {
    // If the browser ends SpeechRecognition almost immediately with no error and no speech,
    // surface a clear diagnostic instead of silently resetting the mic button.
    if (!manuallyStopped && !hadError && !hadResult && Date.now() - startedAt < 2500) {
      callbacks.onError(
        "NETWORK",
        "Voice recognition stopped immediately (browser speech service unavailable or mic blocked). Type below instead.",
      );
    }
    finish();
  };

  try {
    recognition.start();
  } catch (err) {
    callbacks.onError(
      "UNKNOWN",
      `Could not start microphone (${err instanceof Error ? err.message : "unknown"}). Type below.`,
    );
    finish();
    return null;
  }

  return {
    stop: () => {
      manuallyStopped = true;
      try {
        recognition.stop();
      } catch {
        finish();
      }
    },
    abort: () => {
      manuallyStopped = true;
      try {
        recognition.abort();
      } catch {
        finish();
      }
    },
  };
}
