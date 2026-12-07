// Shared busy-loop helpers for the main-thread task demos.

/** Yield to the next macrotask so paint and PerformanceObserver can flush. */
export function macrotask() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * Resolve once the page has had a frame to paint. Chrome often records no
 * longtask entry for a task that starts before the first frame, so the demos
 * wait for this before they start working. The timer covers tabs where frames
 * are paused (a background tab never runs requestAnimationFrame).
 */
export function afterNextPaint({ raf = globalThis.requestAnimationFrame, timeoutMs = 100 } = {}) {
  return new Promise((resolve) => {
    const done = () => setTimeout(resolve, 0);
    if (typeof raf === "function") raf(done);
    setTimeout(done, timeoutMs);
  });
}

export async function runBusyLoop({
  durationMs = 2000,
  minIterations = 10_000_000,
  yieldEvery = 0,
  yieldFn = null,
  now = Date.now,
} = {}) {
  const start = now();
  let count = 0;
  let diff = 0;
  let yields = 0;
  while (diff < durationMs || count < minIterations) {
    if (yieldEvery > 0 && yieldFn && count > 0 && count % yieldEvery === 0) {
      await yieldFn();
      yields += 1;
    }
    count += 1;
    diff = now() - start;
  }
  return { elapsedMs: diff, iterations: count, yields };
}

/** Total Blocking Time-style summary for Performance longtask entries. */
export function summarizeLongTasks(entries, { blockingThresholdMs = 50 } = {}) {
  let count = 0;
  let maxMs = 0;
  let totalMs = 0;
  let blockingMs = 0;
  for (const e of entries) {
    const d = Number(e.duration) || 0;
    count += 1;
    totalMs += d;
    if (d > maxMs) maxMs = d;
    if (d > blockingThresholdMs) blockingMs += d - blockingThresholdMs;
  }
  return {
    count,
    maxMs,
    totalMs,
    blockingMs,
    supported: true,
  };
}

export function formatTaskStatus({ elapsedMs, yields, longTasks }) {
  const seconds = (elapsedMs / 1000).toFixed(0);
  const yieldPart = yields != null ? `, ${yields.toLocaleString()} yields` : "";
  if (!longTasks?.supported) {
    return `Task done after about ${seconds}s${yieldPart}. Long-task timing is not available in this browser.`;
  }
  return `Task done after about ${seconds}s${yieldPart}. Long tasks: ${longTasks.count}, max ${Math.round(longTasks.maxMs)} ms, blocking ${Math.round(longTasks.blockingMs)} ms.`;
}

/**
 * Observe long tasks. Call flush() after the busy work (and a macrotask hop)
 * so entries delivered at the end of a blocking task are included.
 */
export function startLongTaskObserver({ PerformanceObserver: PO = globalThis.PerformanceObserver } = {}) {
  const entries = [];
  // observe() ignores an entry type the browser does not know instead of
  // throwing, which would read as "0 long tasks" in Firefox and Safari.
  if (typeof PO !== "function" || !PO.supportedEntryTypes?.includes("longtask")) {
    return { supported: false, entries, flush: () => entries };
  }
  let observer;
  try {
    observer = new PO((list) => {
      for (const e of list.getEntries()) entries.push(e);
    });
    observer.observe({ type: "longtask", buffered: true });
  } catch {
    return { supported: false, entries, flush: () => entries };
  }
  return {
    supported: true,
    entries,
    flush() {
      for (const e of observer.takeRecords()) entries.push(e);
      return entries;
    },
  };
}

/** After busy work: wait a macrotask, then flush observer records. */
export async function readLongTasks(observer) {
  await macrotask();
  if (!observer?.supported) return { supported: false };
  return summarizeLongTasks(observer.flush());
}
