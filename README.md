# React LLM Stream Demo

High-performance React chat with real-time text streaming. Zero re-renders during stream via direct DOM mutation, `useRef`, and `React.memo`. ~4 re-renders per exchange regardless of response length.

**Live demo:** [andrescabana86.github.io/react-llm-stream-demo](https://andrescabana86.github.io/react-llm-stream-demo/)

**Stack:** React 19 · TypeScript · Vite 8 · Web Workers

---

## 1. Getting Started

```bash
git clone https://github.com/andrescabana86/react-llm-stream-demo.git
cd react-llm-stream-demo
npm install
npm run dev
```

Build for production:

```bash
npm run build
npm run preview
```

Deploy to GitHub Pages:

```bash
npm run deploy
```

---

## 2. The Core Problem

When you build a chat with streaming text, the naive approach is:

```js
const [text, setText] = useState("");

setInterval(() => {
  setText(prev => prev + nextChar);
}, 16);
```

**What happens:** every `setState` call schedules a re-render. At 60fps that's 60 re-renders per second. Each re-render runs your component function, generates a new Virtual DOM tree, diffs it against the previous one, and patches the real DOM. All of that work just to append one character.

**The insight:** React's rendering pipeline is designed for UI state that users interact with — not for high-frequency text output. You're using a hammer to drive a screw.

---

## 3. Project Architecture

```text
App
├── useStreaming (hook)           ← rendering logic only, data-source agnostic
│   ├── state: phase             ← "idle" | "streaming" | "done"
│   ├── state: charsPerSec       ← measured throughput after stream ends
│   ├── ref: domRef              ← points to the output <span>
│   ├── ref: startTimeRef        ← stream start time for measurement
│   └── ref: totalCharsRef       ← total characters written during stream
│
├── streamWorker.ts (Web Worker) ← simulates SSE chunks on a separate thread
│   └── postMessage({ chunk, done })
│
├── StreamingTextbox (component) ← live stream output, reusable
│   ├── receives: domRef, phase
│   └── wrapped in React.memo()
│
├── MessageBubble (component)    ← history messages
│   └── wrapped in React.memo()
│
├── ChatInput (component)        ← textarea + send button
│   └── wrapped in React.memo()
│
└── App state
    ├── messages[]               ← message history
    ├── input                    ← textarea value
    └── respIdx                  ← mock response index
```

---

## 4. Components and Their Role

### `useStreaming` — the hook

Data-source agnostic rendering hook. Exposes three integration points:

- `start()` — clears the DOM span and enters `"streaming"` phase
- `onChunk(chunk)` — appends a chunk directly to the DOM node, no re-render
- `stop()` — computes `charsPerSec` and enters `"done"` phase

Everything that changes at high frequency lives in refs, not state — so writing chunks to the DOM triggers zero re-renders.

### `streamWorker.ts` — the Web Worker

Simulates a real SSE stream on a separate thread. Receives the full mock text, splits it into chunks of 3 characters every 16ms, and sends them back via `postMessage`. Running on a separate thread means the timer doesn't compete with React renders or browser paint on the main thread.

In a real app, replace the Worker with a `fetch` SSE reader or WebSocket — the hook contract (`start` / `onChunk` / `stop`) stays the same.

### `StreamingTextbox`

Receives `domRef` and `phase` from the hook. The `<span ref={domRef}>` is always mounted so the hook always has a valid DOM node to write to. The blinking cursor is pure CSS `@keyframes` — zero JS, zero re-renders.

### `MessageBubble`

Renders one message from the history. Wrapped in `React.memo` with primitive props (`role`, `text`, `charsPerSec`) so it renders exactly once after mounting and never again.

### `ChatInput`

The textarea and Send button. Wrapped in `React.memo`. Receives stable `useCallback` references from App so the memo is never broken by new function references.

### `App`

The orchestrator. Manages state, creates the Worker, wires `worker.onmessage` to `onChunk` and `stop`, and captures the streamed text into the message history when `phase` reaches `"done"`. Includes cleanup logic that terminates the Worker if the component unmounts mid-stream, preventing memory leaks and orphaned timers.

---

## 5. Information Flow

```text
User hits Send
│
├── handleSend runs
│   ├── setMessages([...prev, { role: "user", text }])  ┐
│   ├── setInput("")                                     ├─ batched into one re-render (#1)
│   └── setRespIdx(i => i + 1)                          ┘
│
└── requestAnimationFrame(() => { ... })
      │
      │   [browser paints the user bubble first]
      │
      ├── start()                         ← re-render #2 (phase → "streaming")
      ├── worker.postMessage({ text })    ← Worker starts sending chunks
      │
      │   [Worker thread — separate from main thread]
      │   every 16ms: postMessage({ chunk: "Rea", done: false })
      │               postMessage({ chunk: "ct.", done: false })
      │               ...
      │               postMessage({ chunk: "", done: true })
      │
      │   [Main thread — worker.onmessage]
      │   each chunk: onChunk(chunk) → domRef.current.textContent += chunk
      │               ZERO re-renders
      │
      └── done: true → stop()            ← re-render #3 (phase → "done")
            │
            └── useEffect detects phase === "done"
                  ├── reads text from domRef.current.textContent
                  ├── clears domRef.current.textContent
                  └── setMessages([...prev, { role: "assistant", text }])
                                         ← re-render #4
```

**Total: ~4 re-renders per exchange, regardless of how many characters the response has.**

`requestAnimationFrame` is the visual hinge: it guarantees the user bubble is painted before the stream starts. Without it, both would appear in the same frame.

> **Note:** if the component unmounts mid-stream (e.g. route change), a cleanup `useEffect` terminates the Worker to prevent orphaned timers and memory leaks.

---

## 6. The `useStreaming` Hook — Implementation

### State and Refs

The hook manages **two pieces of React state**:

```ts
const [phase, setPhase] = useState<Phase>("idle");
const [charsPerSec, setCharsPerSec] = useState<number | null>(null);
```

Everything that changes at high frequency lives in **refs**:

```ts
const domRef = useRef<HTMLSpanElement | null>(null);  // DOM node to write to
const startTimeRef = useRef<number>(0);               // stream start time
const totalCharsRef = useRef<number>(0);              // characters written so far
```

**Why refs and not state?**

`useRef` is mutable without triggering a re-render. Updating `totalCharsRef` on every chunk doesn't cause React to do anything — it's just a number in memory.

### `start()`

Clears the DOM span, resets counters, and enters `"streaming"` phase — one re-render:

```ts
const start = useCallback(() => {
  if (domRef.current) domRef.current.textContent = "";
  startTimeRef.current = performance.now();
  totalCharsRef.current = 0;
  setPhase("streaming");
}, []);
```

### `onChunk(chunk)`

The critical function — writes directly to the DOM, bypassing React entirely:

```ts
const onChunk = useCallback((chunk: string) => {
  if (domRef.current) {
    totalCharsRef.current += chunk.length;
    domRef.current.textContent += chunk;  // direct DOM mutation — zero re-renders
  }
}, []);
```

### `stop()`

Computes throughput and enters `"done"` phase — one re-render:

```ts
const stop = useCallback(() => {
  const elapsedSec = (performance.now() - startTimeRef.current) / 1000;
  if (totalCharsRef.current > 0) {
    setCharsPerSec(Math.round(totalCharsRef.current / elapsedSec));
  }
  setPhase("done");
}, []);
```

---

## 7. What Is `requestAnimationFrame` and Why We Use It

`requestAnimationFrame` schedules a callback to run **just before the browser's next repaint**.

The browser has a paint cycle, typically 60 times per second (~16ms per frame):

```text
│── JS runs ──│── browser paints ──│── JS runs ──│── browser paints ──│
      ↑                                   ↑
  rAF fires here                     rAF fires here
```

In this project it's used here:

```ts
const handleSend = () => {
  setMessages([...prev, { role: "user", text }]);  // schedules re-render
  setInput("");
  setRespIdx(i => i + 1);

  requestAnimationFrame(() => start(answer));  // ← paint barrier
};
```

**Why?** Without `rAF`, `start()` would run in the same tick as the `setState` calls. React would batch everything and the user bubble and the stream start would appear in the same frame — the user would never see their message before the response begins.

With `rAF`:

```text
tick 1:  setMessages, setInput, setRespIdx → re-render scheduled
tick 2:  React flushes → user bubble appears in the DOM
tick 3:  browser paints → user SEES their message
         └── rAF fires → start() → Worker starts → setPhase("streaming")
```

`requestAnimationFrame` acts as a paint barrier: it guarantees the user bubble is painted **before** the stream starts.

### Alternatives to `requestAnimationFrame`

There is no React hook that directly replaces `rAF` for this use case. The closest options and their trade-offs:

| Alternative | When it runs | Guarantees paint first |
| --- | --- | --- |
| `requestAnimationFrame` | before next repaint | yes |
| `setTimeout(fn, 0)` | next macrotask | sometimes |
| `Promise.resolve().then` | next microtask | no |
| `queueMicrotask` | next microtask | no |
| `useEffect` | after render, before paint | no |

`setTimeout(fn, 0)` is a macrotask and runs after the stack clears, but is not synchronized with the paint cycle — inconsistent across browsers and load conditions.

`Promise.resolve().then()` and `queueMicrotask` are microtasks — they run **before** the browser paints, which is the opposite of what we want. `start()` would fire before the user bubble is visible.

`useEffect` runs after the DOM update but React may execute it before the browser has painted — not guaranteed to be after the visual update.

**`requestAnimationFrame` is the only option synchronized with the browser's paint cycle.** It has no native equivalent in React.

---

## 8. Connecting a Real Data Source

The hook is data-source agnostic. To replace the Worker with a real LLM API, swap only the block inside `handleSend` — the hook contract never changes:

```ts
// Web Worker (this demo)
const worker = new Worker(...);
worker.onmessage = ({ data }) => {
  if (!data.done) onChunk(data.chunk);
  else stop();
};
start();
worker.postMessage({ text: answer });

// fetch SSE (real LLM API)
const response = await fetch("/api/chat", { method: "POST", body: ... });
const reader = response.body.getReader();
const decoder = new TextDecoder();
start();
while (true) {
  const { done, value } = await reader.read();
  if (done) { stop(); break; }
  onChunk(decoder.decode(value));
}

// WebSocket
const ws = new WebSocket(url);
start();
ws.onmessage = ({ data }) => onChunk(data);
ws.onclose = () => stop();
```

---

## Deep Dive: React Internals

The sections below explain the React and browser concepts that make this approach work. They're reference material — not required to understand or use the demo.

### React's Render Cycle

When you call `setState`, React doesn't re-render immediately — it goes through these steps:

1. You call `setState`
2. React marks the component as "dirty"
3. On the next tick, React calls your component function again from scratch
4. It generates a new Virtual DOM tree
5. It diffs the new tree against the previous one (reconciliation)
6. It applies only the changed nodes to the real DOM

The expensive part isn't step 6 (DOM patching) — it's steps 3–5. Running your function, allocating new objects for the Virtual DOM, and walking the tree to find differences all happen in the main JS thread and block everything else.

**The question is:** what if you could update the screen without going through steps 3–5 at all? That's exactly what this demo does.

### What Is a Tick?

A **tick** is one iteration of the JavaScript event loop.

JavaScript is single-threaded, so it processes work in a queue. Each item in the queue runs to completion before the next one starts. One of those items completing is called a "tick".

When you call `setState`, React doesn't re-render immediately — it queues the re-render and processes it on the next tick. This is why multiple `setState` calls in the same tick can be batched into one re-render (automatic batching, introduced in React 18 and carried forward in React 19).

A rough mental model:

```text
tick 1: your click handler runs → setState called → render queued
tick 2: React processes the queue → component function runs → DOM updated
tick 3: browser paints the new pixels
```

### Where Does React Schedule Renders? (Microtasks vs Macrotasks)

React 18+ uses **microtasks** (via `queueMicrotask` or `Promise.resolve()`) to schedule renders in most cases.

```text
Call Stack
│
├── your code runs (setState called)
│
└── Call Stack empties
    │
    ├── Microtask queue drains first  ← React schedules here
    │   └── React flushes the render, runs component functions, diffs VDOM
    │
    └── Macrotask queue runs next
        └── setTimeout, setInterval, I/O callbacks
```

**Why microtasks?** Because they run before the browser gets a chance to paint. React wants to batch all state updates from the current synchronous block and flush them together before the next frame — microtasks guarantee that.

**Exception:** if React is in concurrent mode with `startTransition`, it can intentionally defer work to later, yielding to the browser between chunks. But for normal `setState`, it's microtasks.
