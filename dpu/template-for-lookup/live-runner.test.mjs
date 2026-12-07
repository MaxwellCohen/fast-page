import test from "node:test";
import assert from "node:assert/strict";
import { clampInt, medianBy, formatCsv, formatJson, runSuite, LIMITS } from "./live-runner.js";

test("clampInt bounds and falls back", () => {
  assert.equal(clampInt("1500", { min: 1, max: 2000, fallback: 100 }), 1500);
  assert.equal(clampInt(0, { min: 1, max: 2000, fallback: 100 }), 1);
  assert.equal(clampInt(99_999, { min: 1, max: LIMITS.nMax, fallback: 100 }), LIMITS.nMax);
  assert.equal(clampInt("nope", { min: 1, max: 10, fallback: 7 }), 7);
  assert.equal(clampInt("", { min: 0, max: 10, fallback: 3 }), 3);
});

test("medianBy picks the middle parseMs row", () => {
  assert.equal(medianBy([]), null);
  const rows = [{ parseMs: 30 }, { parseMs: 10 }, { parseMs: 20 }];
  assert.equal(medianBy(rows).parseMs, 20);
});

test("formatCsv escapes and includes a trailing newline", () => {
  const csv = formatCsv([{ variant: "a,b", n: 1, pad: 0, parseMs: 1.5, patched: 0, templatesLeft: 1, nodes: 2, ratio: 1 }]);
  assert.match(csv, /^variant,n,pad,parseMs,patched,templatesLeft,nodes,ratio\n/);
  assert.match(csv, /"a,b"/);
  assert.match(csv, /\n$/);
});

test("formatJson wraps results with meta", () => {
  const json = JSON.parse(formatJson([{ variant: "baseline", parseMs: 1 }], { n: 2, pad: 0 }));
  assert.equal(json.n, 2);
  assert.equal(json.results[0].variant, "baseline");
});

test("runSuite medians samples and computes ratios", async () => {
  const variants = ["baseline", "unmatched"];
  let calls = 0;
  const seen = [];
  const load = async (spec) => {
    calls += 1;
    return { variant: spec.variant, n: spec.n, pad: spec.pad, parseMs: spec.variant === "baseline" ? 10 + (calls % 3) : 100, patched: 0, templatesLeft: 0, nodes: 1 };
  };
  const rows = await runSuite({
    variants,
    n: 5,
    pad: 0,
    buildPage: () => "",
    runs: 3,
    load,
    onRow: (r) => seen.push(r.variant),
  });
  assert.deepEqual(seen, variants);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].variant, "baseline");
  assert.equal(rows[1].ratio, rows[1].parseMs / rows[0].parseMs);
  assert.equal(calls, 6);
});

test("runSuite honors AbortSignal", async () => {
  const ac = new AbortController();
  ac.abort();
  await assert.rejects(
    () =>
      runSuite({
        variants: ["baseline"],
        n: 1,
        pad: 0,
        buildPage: () => "",
        signal: ac.signal,
        load: async () => ({ parseMs: 1 }),
      }),
    { name: "AbortError" }
  );
});
