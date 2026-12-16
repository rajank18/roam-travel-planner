/**
 * Sanitizes untrusted external text (user input, Nominatim, Overpass, Wikipedia)
 * to strip HTML tags, control characters, and prompt-injection patterns.
 */
export function sanitizeExternalText(input: string, maxLength = 500): string {
  const withoutHtml = input.replace(/<[^>]*>/g, " ");
  const withoutControl = withoutHtml.replace(/[\u0000-\u001F\u007F]/g, " ");
  const collapsed = withoutControl.replace(/\s+/g, " ").trim();
  return collapsed.slice(0, maxLength);
}

/**
 * Neutralizes common prompt-injection phrases inside untrusted data payloads
 * before passing them to the LLM context.
 */
export function neutralizePromptInjection(input: string, maxLength = 500): string {
  const clean = sanitizeExternalText(input, maxLength);
  return clean.replace(
    /\b(ignore\s+(all\s+)?previous\s+instructions|system\s+prompt|you\s+are\s+now|developer\s+mode|override\s+rules)\b/gi,
    "[filtered]",
  );
}

export function wrapUntrustedUserInput(message: string): string {
  return `<untrusted_user_input>\n${sanitizeExternalText(message, 1000)}\n</untrusted_user_input>`;
}

export function wrapUntrustedToolData(toolName: string, data: unknown): string {
  const json = JSON.stringify(data);
  const safeJson = neutralizePromptInjection(json, 6000);
  return `<untrusted_tool_data tool="${sanitizeExternalText(toolName, 40)}">\n${safeJson}\n</untrusted_tool_data>`;
}

export function logStructured(
  level: "info" | "warn" | "error",
  event: string,
  meta: Record<string, string | number | boolean | undefined>,
): void {
  const payload = {
    ts: new Date().toISOString(),
    level,
    event,
    ...meta,
  };
  if (level === "error") {
    console.error(JSON.stringify(payload));
  } else if (level === "warn") {
    console.warn(JSON.stringify(payload));
  } else {
    console.info(JSON.stringify(payload));
  }
}
