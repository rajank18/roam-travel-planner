import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ChatPanel } from "@/components/chat/ChatPanel";

describe("ChatPanel component", () => {
  it("renders empty state with example prompts and submits selected prompt", () => {
    const onSend = vi.fn();
    render(
      <ChatPanel
        messages={[]}
        isThinking={false}
        isOffline={false}
        lastSpokenSummary={null}
        onSendMessage={onSend}
      />,
    );

    const exampleBtn = screen.getByRole("button", {
      name: /Plan a 2-day trip from Bengaluru to Hampi/i,
    });
    fireEvent.click(exampleBtn);
    expect(onSend).toHaveBeenCalledWith("Plan a 2-day trip from Bengaluru to Hampi under ₹4,000");
  });

  it("shows offline banner and disables submission when offline", () => {
    render(
      <ChatPanel
        messages={[]}
        isThinking={false}
        isOffline={true}
        lastSpokenSummary={null}
        onSendMessage={vi.fn()}
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent(/offline/i);
    expect(screen.getByRole("button", { name: /Send message/i })).toBeDisabled();
  });

  it("falls back to text input when SpeechRecognition is unsupported", () => {
    render(
      <ChatPanel
        messages={[]}
        isThinking={false}
        isOffline={false}
        lastSpokenSummary={null}
        onSendMessage={vi.fn()}
      />,
    );

    const micBtn = screen.getByRole("button", { name: /Voice unsupported/i });
    expect(micBtn).toBeDisabled();
    expect(screen.getByPlaceholderText(/voice unavailable/i)).toBeInTheDocument();
  });
});
