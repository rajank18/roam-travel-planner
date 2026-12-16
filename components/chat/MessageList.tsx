"use client";

import type { ReactNode } from "react";
import type { ToolTraceItem } from "@/lib/types/api";
import type { TripDiffEntry } from "@/lib/types/trip";

export interface UiChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  diff?: TripDiffEntry[];
  toolTrace?: ToolTraceItem[];
  followUpQuestions?: string[];
  warnings?: string[];
}

function renderInlineBold(text: string, keyPrefix: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={`${keyPrefix}-b-${idx}`} className="font-semibold text-slate-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={`${keyPrefix}-t-${idx}`}>{part}</span>;
  });
}

function FormattedReply({ content }: { content: string }) {
  const lines = content.split(/\r?\n/);
  const blocks: ReactNode[] = [];
  let listItems: string[] = [];

  const flushList = (keyIdx: number) => {
    if (listItems.length === 0) return;
    blocks.push(
      <ul key={`ul-${keyIdx}`} className="my-1.5 list-disc space-y-1 pl-4">
        {listItems.map((item, idx) => (
          <li key={`li-${keyIdx}-${idx}`} className="text-[13px] leading-relaxed text-slate-700">
            {renderInlineBold(item, `li-${keyIdx}-${idx}`)}
          </li>
        ))}
      </ul>,
    );
    listItems = [];
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(idx);
      return;
    }

    const headingMatch = line.match(/^#{1,3}\s+(.+)$/);
    if (headingMatch) {
      flushList(idx);
      blocks.push(
        <h4
          key={`h-${idx}`}
          className="mt-2.5 mb-1 text-[13px] font-semibold text-slate-900 first:mt-0"
        >
          {renderInlineBold(headingMatch[1], `h-${idx}`)}
        </h4>,
      );
      return;
    }

    const bulletMatch = line.match(/^[-*•]\s+(.+)$/);
    if (bulletMatch) {
      listItems.push(bulletMatch[1]);
      return;
    }

    flushList(idx);
    blocks.push(
      <p key={`p-${idx}`} className="my-1 text-[13px] leading-relaxed text-slate-700 first:mt-0 last:mb-0">
        {renderInlineBold(line, `p-${idx}`)}
      </p>,
    );
  });

  flushList(lines.length);
  return <div>{blocks}</div>;
}

export function MessageList({
  messages,
  isThinking,
  onSelectFollowUp,
}: {
  messages: UiChatMessage[];
  isThinking: boolean;
  onSelectFollowUp: (question: string) => void;
}) {
  return (
    <div
      className="flex-1 space-y-4 overflow-y-auto pr-1"
      role="log"
      aria-live="polite"
      aria-label="Conversation history"
    >
      {messages.map((msg) => {
        const isUser = msg.role === "user";
        return (
          <div key={msg.id} className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}>
            <div
              className={`max-w-[90%] text-[13px] leading-relaxed ${
                isUser
                  ? "rounded-2xl rounded-br-sm bg-teal-700 px-3.5 py-2 text-white shadow-2xs"
                  : "rounded-2xl rounded-bl-sm border border-slate-200/80 bg-white/90 px-3.5 py-2.5 text-slate-700 shadow-2xs"
              }`}
            >
              {isUser ? msg.content : <FormattedReply content={msg.content} />}
            </div>

            {msg.warnings && msg.warnings.length > 0 && (
              <p className="mt-1 text-[11px] text-amber-700">{msg.warnings.join(" ")}</p>
            )}

            {msg.followUpQuestions && msg.followUpQuestions.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {msg.followUpQuestions.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => onSelectFollowUp(q)}
                    className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700 transition hover:border-teal-500/50 hover:text-teal-800"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })}

      {isThinking && (
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-teal-600" />
          <span>Planning...</span>
        </div>
      )}
    </div>
  );
}
