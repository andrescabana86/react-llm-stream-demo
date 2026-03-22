import { useState, useCallback, useEffect, useRef } from "react";
import { useStreaming } from "./hooks/useStreaming.ts";
import StreamingTextbox from "./components/StreamingTextbox/StreamingTextbox.tsx";
import MessageBubble from "./components/MessageBubble/MessageBubble.tsx";
import ChatInput from "./components/ChatInput/ChatInput.tsx";
import { mockAnswers } from "./data/mockAnswers.ts";
import "./App.css";

interface Message {
  role: "user" | "assistant";
  text: string;
  charsPerSec?: number;
}

const App = () => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState<string>("");
  const [respIdx, setRespIdx] = useState<number>(0);

  // useStreaming only handles rendering — it is data-source agnostic.
  // start(), onChunk(), and stop() are the three integration points.
  const { start, onChunk, stop, phase, domRef, charsPerSec } = useStreaming();

  // ─── DATA SOURCE ──────────────────────────────────────────────────────────
  // This ref holds the current data source (Web Worker in this demo).
  // In a real app, replace this with a fetch SSE reader or a WebSocket:
  //
  //   fetch SSE:   const reader = response.body.getReader()
  //   WebSocket:   const ws = new WebSocket(url)
  //
  // The hook contract stays the same regardless of the data source:
  //   start()           → tells the hook a stream is beginning
  //   onChunk(chunk)    → feeds each text chunk to the hook
  //   stop()            → tells the hook the stream is complete
  // ─────────────────────────────────────────────────────────────────────────
  const workerRef = useRef<Worker | null>(null);

  // When phase reaches "done", capture the streamed text from the DOM
  // and add it to the message history.
  useEffect(() => {
    if (phase === "done") {
      const text = domRef.current?.textContent ?? "";
      if (text) {
        if (domRef.current) domRef.current.textContent = "";
        setMessages((prev) => [
          ...prev,
          { role: "assistant", text, charsPerSec: charsPerSec ?? undefined },
        ]);
      }
    }
  }, [phase, domRef, charsPerSec]);

  const handleSend = useCallback(() => {
    if (phase === "streaming" || !input.trim()) return;

    const userText = input.trim();
    const answer = mockAnswers[respIdx % mockAnswers.length];

    setMessages((prev) => [...prev, { role: "user", text: userText }]);
    setInput("");
    setRespIdx((i) => i + 1);

    // rAF guarantees the user bubble is painted before the stream starts.
    requestAnimationFrame(() => {
      workerRef.current?.terminate();

      // ── REPLACE THIS BLOCK to connect a real data source ────────────────
      // This Web Worker simulates SSE by sending chunks over postMessage.
      // To use a real LLM API, replace the Worker with a fetch SSE reader:
      //
      //   const response = await fetch("/api/chat", { method: "POST", ... });
      //   const reader = response.body.getReader();
      //   const decoder = new TextDecoder();
      //   start();
      //   while (true) {
      //     const { done, value } = await reader.read();
      //     if (done) { stop(); break; }
      //     onChunk(decoder.decode(value));
      //   }
      // ────────────────────────────────────────────────────────────────────
      const worker = new Worker(
        new URL("./workers/streamWorker.ts", import.meta.url),
        { type: "module" }
      );

      worker.onmessage = (e: MessageEvent<{ chunk: string; done: boolean }>) => {
        if (!e.data.done) {
          onChunk(e.data.chunk);
        } else {
          stop();
          worker.terminate();
          workerRef.current = null;
        }
      };

      workerRef.current = worker;
      start();
      worker.postMessage({ text: answer });
      // ── END REPLACE ──────────────────────────────────────────────────────
    });
  }, [phase, input, respIdx, start, onChunk, stop]);

  // Cleanup: terminate the worker if the component unmounts mid-stream.
  useEffect(() => {
    return () => {
      workerRef.current?.terminate();
    };
  }, []);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        handleSend();
      }
    },
    [handleSend]
  );

  return (
    <div className="app">
      <header className="header">
        <h1>React LLM Stream Demo</h1>
        <p className="subtitle">
          Streaming without re-renders — ~5 re-renders per exchange, regardless
          of response length
        </p>
      </header>

      <main className="chat">
        <div className="messages">
          {messages.map((msg, i) => (
            <MessageBubble key={i} role={msg.role} text={msg.text} charsPerSec={msg.charsPerSec} />
          ))}
        </div>

        <div className="stream-area">
          <StreamingTextbox domRef={domRef} phase={phase} />
        </div>
      </main>

      <ChatInput
        input={input}
        phase={phase}
        onInput={setInput}
        onSend={handleSend}
        onKeyDown={handleKeyDown}
      />
    </div>
  );
};

export default App;
