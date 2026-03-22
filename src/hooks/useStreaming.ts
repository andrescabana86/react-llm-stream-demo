import { useState, useRef, useCallback, useEffect } from "react";

export type Phase = "idle" | "streaming" | "done";

export interface UseStreamingReturn {
  start: () => void;
  onChunk: (chunk: string) => void;
  stop: () => void;
  phase: Phase;
  domRef: React.RefObject<HTMLSpanElement | null>;
  charsPerSec: number | null;
}

// Data-source agnostic rendering hook.
// Handles writing stream chunks directly to the DOM — no re-renders during streaming.
//
// Contract:
//   start()         → call when the stream begins
//   onChunk(chunk)  → call for each chunk received from your data source
//   stop()          → call when the stream ends
//
// The caller decides the data source (Web Worker, fetch SSE, WebSocket, etc.)
// This hook only handles how text gets rendered.
export const useStreaming = (): UseStreamingReturn => {
  // The only React state in this hook.
  // Everything else that changes during the stream lives in refs to avoid re-renders.
  const [phase, setPhase] = useState<Phase>("idle");
  const [charsPerSec, setCharsPerSec] = useState<number | null>(null);

  // Ref attached to the <span> in StreamingTextbox.
  // We write directly to this DOM node — bypassing the React reconciler entirely.
  const domRef = useRef<HTMLSpanElement | null>(null);

  // Mutable refs — changing these never triggers a re-render.
  const startTimeRef = useRef<number>(0);   // timestamp when start() was called
  const totalCharsRef = useRef<number>(0);  // total characters written so far

  // Call this when the stream begins.
  // Clears the output span, resets counters, and sets phase to "streaming" (one re-render).
  const start = useCallback(() => {
    if (domRef.current) domRef.current.textContent = "";
    startTimeRef.current = performance.now();
    totalCharsRef.current = 0;
    setPhase("streaming");
  }, []);

  // Call this for every chunk that arrives from the data source.
  // Appends the chunk directly to the DOM node — zero re-renders.
  // This is the key technique: React never knows the text is changing.
  const onChunk = useCallback((chunk: string) => {
    if (domRef.current) {
      totalCharsRef.current += chunk.length;
      domRef.current.textContent += chunk;
    }
  }, []);

  // Call this when the stream is complete.
  // Computes real throughput using elapsed time, then sets phase to "done" (one re-render).
  // App's useEffect will detect "done", read the text from the DOM, and add it to history.
  const stop = useCallback(() => {
    const elapsedSec = (performance.now() - startTimeRef.current) / 1000;
    if (totalCharsRef.current > 0) {
      setCharsPerSec(Math.round(totalCharsRef.current / elapsedSec));
    }
    setPhase("done");
  }, []);

  // Cleanup on unmount: clear the DOM node so stale text doesn't flash
  // if the component is remounted later.
  useEffect(() => {
    return () => {
      if (domRef.current) domRef.current.textContent = "";
    };
  }, []);

  return { start, onChunk, stop, phase, domRef, charsPerSec };
};
