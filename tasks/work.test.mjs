import test from "node:test";
import assert from "node:assert/strict";
import {
  runBusyLoop,
  summarizeLongTasks,
  formatTaskStatus,
  startLongTaskObserver,
  readLongTasks,
  macrotask,
  afterNextPaint,
} from "./work.js";

test("runBusyLoop without yielding finishes by time or min iterations", async () => {
  let t = 0;
  const result = await runBusyLoop({
    durationMs: 5,
    minIterations: 3,
    yieldEvery: 0,
    now: () => t++,
  });
  assert.ok(result.iterations >= 3);
  assert.equal(result.yields, 0);
});

test("runBusyLoop yields on the counter", async () => {
  let t = 0;
  let yieldCalls = 0;
  const result = await runBusyLoop({
    durationMs: 100,
    minIterations: 25,
    yieldEvery: 10,
    yieldFn: async () => {
      yieldCalls += 1;
    },
    now: () => {
      t += 10;
      return t;
    },
  });
  assert.ok(result.yields >= 1);
  assert.equal(yieldCalls, result.yields);
});

test("summarizeLongTasks computes count, max, and blocking time", () => {
  const stats = summarizeLongTasks([{ duration: 40 }, { duration: 120 }, { duration: 80 }]);
  assert.equal(stats.count, 3);
  assert.equal(stats.maxMs, 120);
  assert.equal(stats.totalMs, 240);
  assert.equal(stats.blockingMs, (120 - 50) + (80 - 50));
});

test("formatTaskStatus mentions yields and long tasks", () => {
  const text = formatTaskStatus({
    elapsedMs: 2100,
    yields: 12,
    longTasks: { supported: true, count: 2, maxMs: 90.4, blockingMs: 33.2 },
  });
  assert.match(text, /about 2s/);
  assert.match(text, /12 yields/);
  assert.match(text, /Long tasks: 2/);
  assert.match(text, /max 90 ms/);
});

test("formatTaskStatus handles missing long-task API", () => {
  assert.match(
    formatTaskStatus({ elapsedMs: 1000, yields: 0, longTasks: { supported: false } }),
    /not available/
  );
});

test("startLongTaskObserver flush merges takeRecords after the callback buffer", () => {
  const queued = [{ duration: 1800 }];
  class FakePO {
    static supportedEntryTypes = ["longtask"];
    constructor(cb) {
      this.cb = cb;
    }
    observe() {}
    takeRecords() {
      const out = queued.splice(0);
      return out;
    }
  }
  const observer = startLongTaskObserver({ PerformanceObserver: FakePO });
  assert.equal(observer.supported, true);
  assert.equal(observer.entries.length, 0);
  const flushed = observer.flush();
  assert.equal(flushed.length, 1);
  assert.equal(flushed[0].duration, 1800);
});

test("readLongTasks summarizes after a macrotask hop", async () => {
  const queued = [{ duration: 2000 }];
  class FakePO {
    static supportedEntryTypes = ["longtask"];
    observe() {}
    takeRecords() {
      return queued.splice(0);
    }
  }
  const observer = startLongTaskObserver({ PerformanceObserver: FakePO });
  const stats = await readLongTasks(observer);
  assert.equal(stats.count, 1);
  assert.equal(stats.maxMs, 2000);
  assert.ok(stats.blockingMs >= 1950);
});

test("macrotask resolves on a later turn", async () => {
  let ordered = "";
  const p = macrotask().then(() => {
    ordered += "b";
  });
  ordered += "a";
  await p;
  assert.equal(ordered, "ab");
});

test("startLongTaskObserver reports unsupported when longtask is not an entry type", async () => {
  class NoLongTaskPO {
    static supportedEntryTypes = ["resource"];
    observe() {}
    takeRecords() {
      return [];
    }
  }
  const observer = startLongTaskObserver({ PerformanceObserver: NoLongTaskPO });
  assert.equal(observer.supported, false);
  assert.deepEqual(await readLongTasks(observer), { supported: false });
  assert.equal(startLongTaskObserver({ PerformanceObserver: undefined }).supported, false);
});

test("afterNextPaint waits for a frame, or for the timer when frames are paused", async () => {
  let frame;
  let resolved = false;
  const p = afterNextPaint({ raf: (cb) => { frame = cb; }, timeoutMs: 500 }).then(() => { resolved = true; });
  await macrotask();
  assert.equal(resolved, false);
  frame();
  await macrotask();
  await macrotask();
  assert.equal(resolved, true);
  await p;

  const started = Date.now();
  await afterNextPaint({ raf: () => {}, timeoutMs: 20 });
  assert.ok(Date.now() - started >= 15);
  await afterNextPaint({ raf: undefined, timeoutMs: 0 });
});
