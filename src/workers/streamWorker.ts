const CHARS_PER_CHUNK = 3;
const CHUNK_INTERVAL_MS = 16;

self.onmessage = (e: MessageEvent<{ text: string }>) => {
  const { text } = e.data;
  let pos = 0;

  const interval = setInterval(() => {
    pos += CHARS_PER_CHUNK;
    const chunk = text.slice(pos - CHARS_PER_CHUNK, pos);

    self.postMessage({ chunk, done: false });

    if (pos >= text.length) {
      clearInterval(interval);
      self.postMessage({ chunk: "", done: true });
    }
  }, CHUNK_INTERVAL_MS);
};
