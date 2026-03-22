import React from "react";
import type { Phase } from "../../hooks/useStreaming.ts";
import "./StreamingTextbox.css";

interface StreamingTextboxProps {
  domRef: React.RefObject<HTMLSpanElement | null>;
  phase: Phase;
}

const StreamingTextbox = React.memo(({ domRef, phase }: StreamingTextboxProps) => {
  const isStreaming = phase === "streaming";
  const isDone = phase === "done";
  const isIdle = phase === "idle";

  return (
    <div
      className={`streaming-box ${isStreaming ? "streaming" : ""} ${isDone ? "done" : ""}`}
    >
      <span ref={domRef} className="stream-text" />
      <span
        className="cursor"
        style={{ visibility: isIdle ? "hidden" : "visible" }}
      />
      {isIdle && <span className="placeholder">Waiting for any question...</span>}
    </div>
  );
});

export default StreamingTextbox;
