import React from "react";
import type { Phase } from "../../hooks/useStreaming.ts";
import "./ChatInput.css";

interface ChatInputProps {
  input: string;
  phase: Phase;
  onInput: (value: string) => void;
  onSend: () => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void;
}

const ChatInput = React.memo(({
  input,
  phase,
  onInput,
  onSend,
  onKeyDown,
}: ChatInputProps) => {
  const isStreaming = phase === "streaming";

  return (
    <footer className="input-area">
      <textarea
        className="input"
        value={input}
        onChange={(e) => onInput(e.target.value)}
        onKeyDown={onKeyDown}
        placeholder="Ask about React performance... (Enter to send)"
        rows={2}
        disabled={isStreaming}
      />
      <button
        className="send-btn"
        onClick={onSend}
        disabled={isStreaming || !input.trim()}
      >
        {isStreaming ? "..." : "Send"}
      </button>
    </footer>
  );
});

export default ChatInput;
