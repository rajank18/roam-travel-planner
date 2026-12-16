const EXAMPLE_PROMPTS = [
  "Plan a 2-day trip from Bengaluru to Hampi under ₹4,000",
  "Weekend nature getaway near Pune for 3 friends",
  "1-day heritage & food walk in Jaipur under ₹2,000",
];

export function EmptyState({ onSelectPrompt }: { onSelectPrompt: (prompt: string) => void }) {
  return (
    <div className="flex flex-col items-center justify-center py-2 text-center">
      <div className="flex flex-wrap justify-center gap-2">
        {EXAMPLE_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            type="button"
            onClick={() => onSelectPrompt(prompt)}
            className="rounded-full border border-slate-200/90 bg-white/90 px-3.5 py-1.5 text-xs text-slate-600 shadow-2xs transition hover:border-teal-400/60 hover:text-teal-800 focus-visible:outline-2 focus-visible:outline-teal-600"
          >
            {prompt}
          </button>
        ))}
      </div>
    </div>
  );
}
