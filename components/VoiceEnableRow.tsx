import React from "react";
import { MicOff } from "./Icons";
import { useVoiceAssistant } from "../context/VoiceAssistantContext";

/**
 * Turning voice on, on a phone.
 *
 * When the assistant is off, the floating control is a wide "Enable voice" pill,
 * and at the bottom-right of a phone it sits on top of page content (the journey
 * slide heading, for one). A pill that wide cannot fit beside a full-width card,
 * so on small screens it lives in the flow under the header instead of floating:
 * words, no overlap, and it disappears the moment voice is on and the mic FAB
 * takes over. From sm up there is room, so the floating pill stays.
 */
const VoiceEnableRow: React.FC = () => {
  const { isEnabled, toggleVoice } = useVoiceAssistant();

  if (isEnabled) return null;

  return (
    <section
      aria-label="Voice assistant"
      className="border-b border-slate-200 bg-slate-50 sm:hidden dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="container mx-auto flex items-center justify-between gap-3 px-4 py-2">
        <span className="flex min-w-0 items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
          <MicOff className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="truncate">ARIA voice is off</span>
        </span>
        <button
          type="button"
          onClick={toggleVoice}
          className="shrink-0 rounded-full bg-primary px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-primary-dark"
        >
          Enable voice
        </button>
      </div>
    </section>
  );
};

export default VoiceEnableRow;
