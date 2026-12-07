// Live browser runner for buildPage documents. Pure helpers are unit-tested;
// loadOnce / wireRunner need a DOM and are used from index.html.

export const LIMITS = {
  nMin: 1,
  nMax: 20_000,
  padMin: 0,
  padMax: 200_000,
  runs: 3,
  timeoutMs: 60_000,
};

export function clampInt(raw, { min, max, fallback }) {
  const n = typeof raw === "number" ? raw : Number.parseInt(String(raw ?? ""), 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n | 0));
}

export function medianBy(rows, key = "parseMs") {
  if (!rows.length) return null;
  const sorted = [...rows].sort((a, b) => a[key] - b[key]);
  return sorted[Math.floor(sorted.length / 2)];
}

export function formatCsv(rows) {
  const cols = ["variant", "n", "pad", "parseMs", "patched", "templatesLeft", "nodes", "ratio"];
  const esc = (v) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n") + "\n";
}

export function formatJson(rows, meta = {}) {
  return JSON.stringify({ ...meta, results: rows }, null, 2) + "\n";
}

/** Load one generated document in a hidden iframe; times out or aborts cleanly. */
export function loadOnce(spec, { buildPage, timeoutMs = LIMITS.timeoutMs, signal, createElement = (...a) => document.createElement(...a), body = document.body } = {}) {
  if (signal?.aborted) return Promise.reject(new DOMException("Aborted", "AbortError"));
  return new Promise((resolve, reject) => {
    const frame = createElement("iframe");
    frame.setAttribute("title", `template-for lookup: ${spec.variant}`);
    frame.style.cssText = "position:absolute;width:800px;height:600px;left:-9999px;visibility:hidden";
    let url = "";
    let settled = false;
    const cleanup = () => {
      removeEventListener("message", onMessage);
      signal?.removeEventListener("abort", onAbort);
      clearTimeout(timer);
      frame.remove();
      if (url) URL.revokeObjectURL(url);
    };
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      cleanup();
      fn(value);
    };
    const onMessage = (e) => {
      if (e.source !== frame.contentWindow || !e.data?.templateForLookup) return;
      finish(resolve, e.data.templateForLookup);
    };
    const onAbort = () => finish(reject, new DOMException("Aborted", "AbortError"));
    const timer = setTimeout(() => finish(reject, new Error(`timed out after ${timeoutMs}ms loading ${spec.variant}`)), timeoutMs);
    addEventListener("message", onMessage);
    signal?.addEventListener("abort", onAbort, { once: true });
    try {
      url = URL.createObjectURL(new Blob([buildPage(spec)], { type: "text/html" }));
      frame.src = url;
      body.append(frame);
    } catch (err) {
      finish(reject, err);
    }
  });
}

export async function runSuite({ variants, n, pad, buildPage, runs = LIMITS.runs, timeoutMs = LIMITS.timeoutMs, signal, onProgress, onRow, load = loadOnce }) {
  const rows = [];
  let base;
  for (const variant of variants) {
    onProgress?.(`running ${variant}…`);
    const samples = [];
    for (let i = 0; i < runs; i++) {
      if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
      samples.push(await load({ variant, n, pad }, { buildPage, timeoutMs, signal }));
    }
    const r = medianBy(samples);
    if (variant === "baseline") base = r.parseMs;
    const ratio = base ? r.parseMs / base : NaN;
    const row = { ...r, ratio: Number.isFinite(ratio) ? ratio : null };
    rows.push(row);
    onRow?.(row);
  }
  return rows;
}
