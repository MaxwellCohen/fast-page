import test from "node:test";
import assert from "node:assert/strict";
import { buildPage, VARIANTS } from "./build.js";

test("buildPage rejects unknown variants", () => {
  assert.throws(() => buildPage({ variant: "nope", n: 1 }), /unknown variant/);
});

test("baseline leaves templates in the document", () => {
  const html = buildPage({ variant: "baseline", n: 3 });
  assert.match(html, /id="t0"/);
  assert.match(html, /id="t2"/);
  assert.doesNotMatch(html, / for="/);
  assert.match(html, /templatesLeft:document\.querySelectorAll\("template"\)\.length/);
});

test("matched uses processing instructions and template for", () => {
  const html = buildPage({ variant: "matched", n: 2 });
  assert.match(html, /\<\?start name="t0"\>/);
  assert.match(html, /for="t1"/);
});

test("js-swap inlines swap script and placeholder templates", () => {
  const html = buildPage({ variant: "js-swap", n: 1 });
  assert.match(html, /id="pl-0"/);
  assert.match(html, /\$s\(0\)/);
  assert.doesNotMatch(html, / for="/);
});

test("unmatched-nested wraps trailing templates in a div", () => {
  const html = buildPage({ variant: "unmatched-nested", n: 2, pad: 0 });
  const mainEnd = html.indexOf("</main>");
  const afterMain = html.slice(mainEnd);
  assert.match(afterMain, /<div><template id="t0"/);
  assert.match(afterMain, /<\/div><script>\(function/);
});

test("VARIANTS documents every buildPage variant", () => {
  for (const variant of ["baseline", "unmatched", "unmatched-nested", "matched", "js-swap"]) {
    assert.ok(VARIANTS[variant], variant);
    buildPage({ variant, n: 1 });
  }
});

test("buildPage rejects invalid n and pad", () => {
  assert.throws(() => buildPage({ variant: "baseline", n: -1 }), /n must be/);
  assert.throws(() => buildPage({ variant: "baseline", n: 1.5 }), /n must be/);
  assert.throws(() => buildPage({ variant: "baseline", n: 1, pad: -2 }), /pad must be/);
  assert.throws(() => buildPage({ variant: "baseline", n: NaN }), /n must be/);
});
