import React from "react";
import "./MessageBubble.css";

interface MessageBubbleProps {
  role: "user" | "assistant";
  text: string;
  charsPerSec?: number;
}

const MessageBubble = React.memo(({
  role,
  text,
  charsPerSec,
}: MessageBubbleProps) => {
  return (
    <div className={`bubble bubble-${role}`}>
      <span className="bubble-role">{role === "user" ? "You" : "Agent"}</span>
      <p className="bubble-text">{text}</p>
      {role === "assistant" && charsPerSec !== undefined && (
        <span className="bubble-speed">{charsPerSec} chars/sec</span>
      )}
    </div>
  );
});

export default MessageBubble;
