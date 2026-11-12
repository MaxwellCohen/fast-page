// Loads generated test documents in headless Chrome over the DevTools
// protocol (no dependencies) and prints the parse time each page reports.
//   node bench/measure.mjs            full sweep -> results.json
//   CHROME=/path/to/chrome node bench/measure.mjs
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildPage } from "../build.js";

const here = dirname(fileURLToPath(import.meta.url));
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const RUNS = +(process.env.RUNS || 7);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const median = a => [...a].sort((x, y) => x - y)[a.length >> 1];

const dir = mkdtempSync(join(tmpdir(), "tfl-"));
const port = 9400 + Math.floor(Math.random() * 400);
const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${join(dir, "profile")}`, "--no-first-run", "about:blank"], { stdio: "ignore" });
let version;
for (let i = 0; i < 60 && !version; i++) {
  try { version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); } catch { await sleep(200); }
}
const ws = new WebSocket(version.webSocketDebuggerUrl);
await new Promise(r => (ws.onopen = r));
let id = 0;
const pending = new Map();
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result || m); pending.delete(m.id); } };
const send = (method, params = {}, sessionId) => new Promise(r => { pending.set(++id, r); ws.send(JSON.stringify({ id, method, params, sessionId })); });

async function load(file) {
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  await send("Page.enable", {}, sessionId);
  await send("Page.navigate", { url: pathToFileURL(file).href }, sessionId);
  let result;
  for (let i = 0; i < 600 && !result; i++) {
    await sleep(50);
    const r = await send("Runtime.evaluate", { expression: "JSON.stringify(window.__result||null)", returnByValue: true }, sessionId);
    result = JSON.parse(r.result?.value || "null");
  }
  await send("Target.closeTarget", { targetId });
  return result;
}

async function measure(spec) {
  const file = join(dir, `${spec.variant}-${spec.n}-${spec.pad || 0}.html`);
  writeFileSync(file, buildPage(spec));
  const runs = [];
  let last;
  for (let i = 0; i < RUNS; i++) { last = await load(file); if (!last) break; runs.push(last.parseMs); }
  const row = { ...spec, pad: spec.pad || 0, parseMs: runs.length ? median(runs) : null, runs, patched: last?.patched, templatesLeft: last?.templatesLeft, nodes: last?.nodes };
  console.log(`${spec.variant.padEnd(17)} n=${String(spec.n).padStart(5)} pad=${String(row.pad).padStart(6)}  ${String(row.parseMs).padStart(8)} ms  patched=${row.patched} left=${row.templatesLeft}`);
  return row;
}

const results = { chrome: version.Browser, userAgent: version["User-Agent"], runs: RUNS, byCount: [], byDocumentSize: [] };
for (const n of [250, 500, 1000, 2000, 4000, 8000])
  for (const variant of ["baseline", "unmatched", "unmatched-nested", "matched", "js-swap"]) results.byCount.push(await measure({ variant, n }));
for (const pad of [0, 5000, 10000, 20000, 40000])
  for (const variant of ["baseline", "unmatched"]) results.byDocumentSize.push(await measure({ variant, n: 1000, pad }));
writeFileSync(join(here, "..", "results.json"), JSON.stringify(results, null, 2) + "\n");
ws.close(); chrome.kill(); rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
process.exit(0);
