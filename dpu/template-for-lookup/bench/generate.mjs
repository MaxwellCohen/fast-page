// Writes the static sample pages next to index.html.
//   node bench/generate.mjs [n]      default 4000 templates per page
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildPage, VARIANTS } from "../build.js";

const out = join(dirname(fileURLToPath(import.meta.url)), "..");
const n = +(process.argv[2] || 4000);
for (const variant of Object.keys(VARIANTS)) {
  const html = buildPage({ variant, n });
  writeFileSync(join(out, `${variant}.html`), html);
  console.log(`${variant}.html  ${(html.length / 1024).toFixed(0)} KB`);
}
