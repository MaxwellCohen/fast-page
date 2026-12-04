// Shared busy-loop helpers for the main-thread task demos.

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
