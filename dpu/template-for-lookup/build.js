// Builds one test document as a string. Used by bench/generate.mjs for the
// static sample pages and by index.html for the live runner.
//
//   variant   what the N templates at the end of the page look like
//   n         number of placeholders in the page and templates after them
//   pad       extra plain elements in the page, to grow the document
//             without adding templates
export const VARIANTS = {
  baseline: "N plain <template id> at the end. No `for`. Nothing to look up.",
  unmatched: "N <template for> at the end; no element or marker in the page has those names.",
  "unmatched-nested": "The same unmatched <template for>, but inside a wrapper <div> at the end.",
  matched: "N <?start name>…<?end> ranges in the page and N matching <template for> at the end.",
  "js-swap": "No `for`. N <template id> at the end, each followed by a <script> that swaps it in by id.",
};

// The script swap: find the placeholder by id, drop the fallback up to the
// closing comment, and put the template's content there.
const SWAP =
  `function $s(i,t,p,e,n){t=document.getElementById("t"+i);p=document.getElementById("pl-"+i);` +
  `for(e=p.nextSibling;e.nodeType!=8;e=n)n=e.nextSibling,e.remove();e.replaceWith(t.content);p.remove();t.remove()}`;

export function buildPage({ variant, n, pad = 0 }) {
  if (!(variant in VARIANTS)) throw new Error(`unknown variant "${variant}"`);
  n = Number(n);
  pad = Number(pad);
  if (!Number.isFinite(n) || n < 0 || !Number.isInteger(n)) throw new Error(`n must be a non-negative integer, got ${n}`);
  if (!Number.isFinite(pad) || pad < 0 || !Number.isInteger(pad)) throw new Error(`pad must be a non-negative integer, got ${pad}`);
  const swap = variant === "js-swap";
  const forAttr = variant === "baseline" || swap ? "" : ` for="t$"`;
  let h =
    `<!doctype html><html lang="en"><head><meta charset="utf-8">` +
    `<title>template for lookup: ${variant}, ${n} templates</title>` +
    `<script>var t0 = performance.now();${swap ? SWAP : ""}</script>` +
    `<style>body{font:14px system-ui,sans-serif;margin:1rem}section{display:inline-block;margin:0 .5em .25em 0}` +
    `#result{position:fixed;top:.5rem;right:.5rem;background:#111;color:#fff;padding:.5rem .75rem;border-radius:.5rem;font:600 14px ui-monospace,monospace}</style>` +
    `</head><body><p><a href="./">← template-for lookup</a></p>` +
    `<h1>${variant}: ${n} templates${pad ? `, ${pad} padding elements` : ""}</h1><p>${VARIANTS[variant].replace(/</g, "&lt;")}</p><main>`;
  for (let i = 0; i < n; i++)
    h += swap ? `<section><template id="pl-${i}"></template><i>wait ${i}</i><!--/--></section>` : variant === "matched" ? `<section><?start name="t${i}"><i>wait ${i}</i><?end></section>` : `<section><i>wait ${i}</i></section>`;
  for (let i = 0; i < pad; i++) h += `<span>.</span>`;
  h += `</main>`;
  if (variant === "unmatched-nested") h += `<div>`;
  for (let i = 0; i < n; i++) h += `<template id="t${i}"${forAttr.replace("$", i)}><b>done ${i}</b></template>${swap ? `<script>$s(${i})</script>` : ""}`;
  if (variant === "unmatched-nested") h += `</div>`;
  h +=
    `<script>(function(){var ms=Math.round((performance.now()-t0)*10)/10,` +
    `r={variant:${JSON.stringify(variant)},n:${n},pad:${pad},parseMs:ms,patched:document.querySelectorAll("section b").length,` +
    `templatesLeft:document.querySelectorAll("template").length,nodes:document.getElementsByTagName("*").length};` +
    `var o=document.createElement("div");o.id="result";o.textContent="parse: "+ms+" ms";document.body.appendChild(o);` +
    `window.__result=r;if(parent!==window)parent.postMessage({templateForLookup:r},"*")})()</script></body></html>`;
  return h;
}
