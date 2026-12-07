// On-page timeline of console.log marks relative to window.time.
(function () {
  if (window.__scriptLogPanel) return;
  window.__scriptLogPanel = true;
  const marks = [];
  const orig = console.log.bind(console);
  console.log = function (...args) {
    orig(...args);
    const base = typeof window.time === "number" ? window.time : performance.now();
    marks.push({
      t: Math.round((performance.now() - base) * 10) / 10,
      msg: args.map((a) => (typeof a === "number" ? String(Math.round(a * 10) / 10) : String(a))).join(" "),
    });
    render();
  };

  const panel = document.createElement("aside");
  panel.id = "script-log-panel";
  panel.setAttribute("aria-label", "Script timing log");
  panel.style.cssText =
    "position:fixed;right:.5rem;bottom:.5rem;z-index:9999;max-width:min(24rem,92vw);max-height:40vh;overflow:auto;background:#0f172a;color:#e2e8f0;font:12px/1.4 ui-monospace,Menlo,monospace;padding:.5rem .65rem;border-radius:.4rem;box-shadow:0 4px 16px rgba(0,0,0,.35)";
  panel.innerHTML = "<strong style=\"display:block;margin-bottom:.35rem\">Script log (ms)</strong><ol style=\"margin:0;padding-left:1.1rem\"></ol>";

  // Stay out of the document until it has been parsed, so the panel is never
  // the first thing painted and logging costs the demo nothing while it loads.
  function mount() {
    if (panel.isConnected) return;
    document.body.append(panel);
    render();
  }
  function render() {
    if (!panel.isConnected) return;
    const ol = panel.querySelector("ol");
    ol.replaceChildren(
      ...marks.map((m) => {
        const li = document.createElement("li");
        li.textContent = `${m.t}: ${m.msg}`;
        return li;
      })
    );
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount);
  else mount();
})();
