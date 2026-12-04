// Headless Chrome check: long-task demo must report ≥1 long task near ~2s.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, extname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
};

async function startServer() {
  const server = createServer(async (req, res) => {
    try {
      const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
      const file = path.endsWith("/") ? path + "index.html" : path;
      const body = await readFile(join(root, file));
      res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream" }).end(body);
    } catch {
      res.writeHead(404).end();
    }
  }).listen(0);
  await new Promise((ok) => server.once("listening", ok));
  return { origin: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}

async function withChrome(fn) {
  const userDir = await mkdtemp(join(tmpdir(), "task-verify-"));
  const chrome = spawn(
    CHROME,
    ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${userDir}`, "--no-first-run", "about:blank"],
    { stdio: ["ignore", "ignore", "pipe"] }
  );
  const wsUrl = await new Promise((ok, err) => {
    const t = setTimeout(() => err(new Error("Chrome did not expose a DevTools websocket")), 15_000);
    chrome.stderr.on("data", (d) => {
      const m = /ws:\/\/\S+/.exec(String(d));
      if (m) {
        clearTimeout(t);
        ok(m[0]);
      }
    });
    chrome.on("exit", (code) => err(new Error(`Chrome exited early (${code})`)));
  });
  const ws = new WebSocket(wsUrl);
  await new Promise((ok) => ws.addEventListener("open", ok));
  let id = 0;
  const pending = new Map();
  ws.addEventListener("message", ({ data }) => {
    const msg = JSON.parse(data);
    if (msg.id && pending.has(msg.id)) {
      const { ok, err } = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? err(new Error(msg.error.message)) : ok(msg.result);
    }
  });
  const send = (method, params = {}, sessionId) =>
    new Promise((ok, err) => {
      const i = ++id;
      pending.set(i, { ok, err });
      ws.send(JSON.stringify({ id: i, method, params, sessionId }));
    });
  try {
    return await fn(send);
  } finally {
    ws.close();
    const exited = new Promise((ok) => chrome.once("exit", ok));
    chrome.kill();
    await exited;
    await rm(userDir, { recursive: true, force: true });
  }
}

const server = await startServer();
try {
  const metrics = await withChrome(async (send) => {
    const { targetId } = await send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
    await send("Page.enable", {}, sessionId);
    await send("Runtime.enable", {}, sessionId);
    await send("Page.navigate", { url: `${server.origin}/tasks/long-task/` }, sessionId);
    const deadline = Date.now() + 20_000;
    while (Date.now() < deadline) {
      const { result } = await send(
        "Runtime.evaluate",
        { expression: "window.__taskMetrics ? JSON.stringify(window.__taskMetrics) : null", returnByValue: true },
        sessionId
      );
      if (result.value) return JSON.parse(result.value);
      await new Promise((r) => setTimeout(r, 200));
    }
    throw new Error("timed out waiting for window.__taskMetrics");
  });

  const { longTasks } = metrics;
  if (!longTasks?.supported) throw new Error("long-task observer not supported in this Chrome");
  if (!(longTasks.count >= 1)) throw new Error(`expected ≥1 long task, got ${longTasks.count}`);
  if (!(longTasks.maxMs >= 1500)) throw new Error(`expected max long task ≥1500ms, got ${longTasks.maxMs}`);
  console.log(
    `ok: long tasks=${longTasks.count}, max=${Math.round(longTasks.maxMs)}ms, blocking=${Math.round(longTasks.blockingMs)}ms`
  );
} finally {
  server.close();
}
