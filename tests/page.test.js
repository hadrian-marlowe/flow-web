// Checks on the project page's HTML: every box and button the code looks for exists.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MAIN_KEYS, PRESETS } from "../projects/ball-with-air/settings.js";

const html = readFileSync(new URL("../projects/ball-with-air/index.html", import.meta.url), "utf8");
const all = (re) => [...html.matchAll(re)].map((m) => m[1]);

test("six main boxes, one per main key", () => {
  const keys = all(/<input[^>]*\sdata-key="([^"]+)"[^>]*>/g).filter((k) => MAIN_KEYS.includes(k));
  assert.deepEqual(keys, MAIN_KEYS);
});

test("five ball buttons", () => {
  assert.deepEqual(all(/<button[^>]*\sdata-preset="([^"]+)"/g), PRESETS.map((p) => p.key));
});

test("canvas, full-controls button, home link and the question", () => {
  assert.equal(all(/<canvas\b([^>]*)>/g).length, 1);
  assert.equal(all(/id="(open-full-controls)"/g).length, 1);
  assert.match(html, /href="\.\.\/\.\.\/"/);
  assert.match(html, /How much does air change a ball's flight\?/);
  assert.match(html, /id="buoyancy-notes"/);
  assert.match(html, /id="status"/);
});
