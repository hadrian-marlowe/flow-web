// Checks on the full-controls panel: the same sections as the Python window,
// and every box and button the code looks for exists in the page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { AIR_KEYS, LAUNCH_KEYS, ROW_LABELS, panelSections } from "../projects/ball-with-air/full-controls.js";

const html = readFileSync(new URL("../projects/ball-with-air/index.html", import.meta.url), "utf8");
const all = (re) => [...html.matchAll(re)].map((m) => m.slice(1));

test("sections match Python", () => {
  assert.deepEqual(panelSections().map((s) => s.name), ["launch", "air", "gravity", "view", "readout"]);
  assert.deepEqual(panelSections().filter((s) => s.openAtStart).map((s) => s.name), ["launch", "air", "readout"]);
  assert.deepEqual(all(/<details[^>]*data-section="([^"]+)"/g).map((m) => m[0]), panelSections().map((s) => s.name));
  const openInHtml = all(/<details([^>]*)>/g).filter((m) => /\sopen\b/.test(m[0])).map((m) => m[0].match(/data-section="([^"]+)"/)[1]);
  assert.deepEqual(openInHtml, ["launch", "air", "readout"]);
});

test("panel markup has every box", () => {
  for (const key of [...LAUNCH_KEYS, ...AIR_KEYS]) {
    for (const path of ["0", "1"]) {
      assert.match(html, new RegExp(`<input[^>]*data-path="${path}"[^>]*data-key="${key}"`), `${key} path ${path}`);
    }
  }
  assert.equal(all(/<input[^>]*data-key="g"/g).length, 1);
  assert.deepEqual(all(/data-gravity="([^"]+)"/g).map((m) => m[0]), ["9.8", "1.6", "3.7", "24.8"]);
  assert.deepEqual(all(/name="speed" value="([^"]+)"/g).map((m) => m[0]), ["0.25", "0.5", "1"]);
  for (const id of ["close-full-controls", "equation", "drag-line", "step", "pause-every", "pause-interval",
    "jump-to", "jump-go", "clear-marks", "time-slider", "show-path-b", "autofit", "full-readout"]) {
    assert.match(html, new RegExp(`id="${id}"`), id);
  }
  for (const axis of ["xmin", "xmax", "ymin", "ymax"]) assert.match(html, new RegExp(`data-axis="${axis}"`));
  for (const name of ["arrows", "labels", "cross"]) assert.match(html, new RegExp(`data-show="${name}"`));
});

test("labels are word + symbol", () => {
  assert.equal(ROW_LABELS.angleDeg, "angle (θ) °");
  assert.equal(ROW_LABELS.rho, "density (ρ) kg/m³");
  assert.equal(ROW_LABELS.cd, "drag coefficient (C_d)");
  assert.equal(ROW_LABELS.vx, "horizontal speed (vx) m/s"); // student, 2026-12-14: more professional than "sideways"
  assert.equal(ROW_LABELS.vy, "vertical speed (vy) m/s");
  for (const key of [...LAUNCH_KEYS, ...AIR_KEYS]) assert.ok(html.includes(`>${ROW_LABELS[key]}<`), key);
});

// Review finding (2026-12-14): typed axes and "pause every" used to stay on after
// closing the panel, and the main view has no button to undo them.
import { backToMainView } from "../projects/ball-with-air/full-controls.js";
import { Playback } from "../projects/ball-with-air/playback.js";
import { simulate } from "../projects/ball-with-air/physics.js";

function fakePage() {
  const flight = simulate({ speed: 20, angleDeg: 45 });
  const page = {
    playback: new Playback([flight, flight], { visible: [true, true] }),
    limits: [-0.5, 10, 0, 1],
    axesLocked: true,
    drawOptions: { arrows: true, labels: true, cross: true, marks: true },
    autoFit() { page.axesLocked = false; page.limits = "auto"; },
    setDrawOptions(o) { page.drawOptions = { ...page.drawOptions, ...o }; },
  };
  page.playback.setAutoPause(true, 0.5);
  return page;
}

test("closing the panel gives the main view auto-fit axes, no pause-every and no extras", () => {
  const page = fakePage();
  backToMainView(page);
  assert.equal(page.axesLocked, false);
  assert.equal(page.limits, "auto");
  assert.equal(page.playback.autoPause, false);
  assert.deepEqual(page.drawOptions, { arrows: false, labels: false, cross: false, marks: false });
});
