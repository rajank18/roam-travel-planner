export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

/**
 * Picks a short, natural spoken filler based on the user's prompt so the user
 * gets immediate audio feedback while the AI is working (never added to chat).
 * Returns null for casual greetings / small-talk so Roam doesn't say
 * "planning your trip" to "what is up".
 */
export function pickThinkingCue(userMessage: string): string | null {
  const lower = userMessage.toLowerCase().trim();

  if (
    /^(hi+|hey+|hello+|yo+|sup|what'?s up|what is up|how are you|good (morning|afternoon|evening)|thanks|thank you|ok+|okay)[!?. ]*$/i.test(
      lower,
    )
  ) {
    return null;
  }

  if (/\b(budget|cost|rupee|rs|₹|cheap|expensive|price)\b/.test(lower)) {
    return "Checking your budget and options.";
  }
  if (/\b(remove|delete|drop|change|make it|update|replace|add|trim|move|people|person)\b/.test(lower)) {
    return "Updating your trip.";
  }
  if (/\b(route|distance|how far|drive|km|map|directions)\b/.test(lower)) {
    return "Checking the route.";
  }
  if (/\b(plan|trip|tour|visit|go to|itinerary|travel|places|weekend|day|days)\b/.test(lower)) {
    return "On it, planning your trip.";
  }

  return null;
}

/**
 * Strips markdown and visual symbols (→, ·, ~, emojis) so TTS
 * reads the exact on-screen text naturally without speaking symbol names.
 */
export function stripMarkdownForSpeech(text: string): string {
  return text
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^\s*[-*•]\s+/gm, "")
    .replace(/\s*(?:→|->|=>)\s*/g, ", to ")
    .replace(/\s*[·•|]\s*/g, ", ")
    .replace(/~(?=\d)/g, "about ")
    .replace(/₹\s*([\d,]+(?:\.\d+)?)/g, "$1 rupees")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function cancelSpeech(): void {
  if (!isSpeechSynthesisSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore browser speech synthesis cancellation errors.
  }
}

const PREFERRED_FEMALE_VOICE_PATTERNS = [
  /microsoft\s+aria\s+online/i,
  /microsoft\s+jenny\s+online/i,
  /microsoft\s+neerja\s+online/i,
  /google\s+uk\s+english\s+female/i,
  /google\s+us\s+english/i,
  /samantha/i,
  /microsoft\s+zira/i,
  /microsoft\s+heera/i,
  /female/i,
  /natural/i,
];

function scoreVoice(voice: SpeechSynthesisVoice): number {
  let score = 0;
  if (voice.lang.startsWith("en-")) score += 10;
  if (voice.lang === "en-IN" || voice.lang === "en-GB" || voice.lang === "en-US") score += 5;
  for (const [idx, pattern] of PREFERRED_FEMALE_VOICE_PATTERNS.entries()) {
    if (pattern.test(voice.name)) {
      score += 100 - idx * 5;
      break;
    }
  }
  // Deprioritize robotic default male voices when better female/natural voices exist.
  if (/\b(david|mark|ravi|george|hazel)\b/i.test(voice.name)) {
    score -= 20;
  }
  return score;
}

/**
 * Handles Chrome's asynchronous getVoices() loading race condition
 * by waiting briefly for `voiceschanged` if the initial list is empty.
 */
async function resolvePreferredVoice(): Promise<SpeechSynthesisVoice | null> {
  if (!isSpeechSynthesisSupported()) return null;

  const pickVoice = (voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null => {
    if (voices.length === 0) return null;
    const sorted = [...voices].sort((a, b) => scoreVoice(b) - scoreVoice(a));
    return sorted[0] ?? null;
  };

  const immediate = window.speechSynthesis.getVoices();
  if (immediate.length > 0) {
    return pickVoice(immediate);
  }

  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      window.speechSynthesis.removeEventListener?.("voiceschanged", onVoicesChanged);
      resolve(pickVoice(window.speechSynthesis.getVoices()));
    };
    const onVoicesChanged = () => done();
    window.speechSynthesis.addEventListener?.("voiceschanged", onVoicesChanged);
    setTimeout(done, 600);
  });
}

export async function speakText(
  text: string,
  callbacks: {
    onStart?: () => void;
    onEnd?: () => void;
    onError?: () => void;
  } = {},
): Promise<void> {
  const clean = text.trim();
  if (!clean || !isSpeechSynthesisSupported()) {
    callbacks.onEnd?.();
    return;
  }

  cancelSpeech();
  const voice = await resolvePreferredVoice();

  const utterance = new SpeechSynthesisUtterance(clean);
  if (voice) {
    utterance.voice = voice;
    utterance.lang = voice.lang;
  } else {
    utterance.lang = "en-US";
  }
  utterance.rate = 1.0;
  utterance.pitch = 1.03;

  utterance.onstart = () => callbacks.onStart?.();
  utterance.onend = () => callbacks.onEnd?.();
  utterance.onerror = () => callbacks.onError?.();

  try {
    window.speechSynthesis.speak(utterance);
  } catch {
    callbacks.onError?.();
  }
}
