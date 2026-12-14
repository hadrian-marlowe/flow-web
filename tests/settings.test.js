// Tests for settings.js: the one set of numbers both the main view and the
// full controls work from, and turning them into flights.
import { test } from "node:test";
import assert from "node:assert/strict";
import { close } from "./helpers.js";
import { areaFromDiameterCm } from "../projects/ball-with-air/physics.js";
import { THICK_FLUID_MESSAGE, launchVx, launchVy } from "../projects/ball-with-air/launch.js";
import {
  MAIN_FIELDS, MAIN_KEYS, PRESETS, buildFlights, makeSettings, mainValues, withAirOn, withAirValue, withGravity,
  withMainValue, withPathBOn, withPathValue, withPreset,
} from "../projects/ball-with-air/settings.js";

// Apply a list of [key, text] main-view edits, failing the test if any is refused.
function edited(edits, s = makeSettings()) {
  for (const [key, text] of edits) {
    const result = withMainValue(s, key, text);
    assert.ok(result.settings, `${key} ${text}: ${result.error}`);
    s = result.settings;
  }
  return s;
}

test("starts as baseball, A no air, B air", () => {
  const s = makeSettings();
  const v = mainValues(s);
  close(v.size, 7.4, { abs: 1e-12 });
  assert.deepEqual({ ...v, size: 7.4 }, { speed: 20, angle: 45, size: 7.4, howHeavy: 0.145, density: 1.2, startHeight: 0 });
  assert.equal(s.paths[0].air.on, false);
  assert.equal(s.paths[1].air.on, true);
  assert.equal(s.g, 9.8);
  assert.equal(s.pathBOn, true);
  assert.deepEqual(s.paths[0].launch, { x0: 0, y0: 0, v0: 20, angleDeg: 45 });
});

test("main keys and labels", () => {
  assert.deepEqual(MAIN_KEYS, ["speed", "angle", "size", "howHeavy", "density", "startHeight"]);
  assert.deepEqual(MAIN_FIELDS.map((f) => [f.label, f.unit]), [
    ["speed", "m/s"], ["angle", "°"], ["size", "cm"], ["how heavy", "kg"], ["density", "kg/m³"], ["starting height", "m"],
  ]);
});

test("main edit goes to both paths", () => {
  const s = makeSettings();
  const angled = edited([["angle", "30"]], s);
  assert.deepEqual(angled.paths.map((p) => p.launch.angleDeg), [30, 30]);
  const dense = edited([["density", "1000"]], s);
  assert.deepEqual(dense.paths.map((p) => p.air.rho), [1000, 1000]);
  assert.equal(dense.paths[0].air.on, false);
  assert.deepEqual(s, makeSettings(), "the original settings must not change");
});

test("presets set mass and size", () => {
  assert.deepEqual(PRESETS.map((p) => p.key), ["pingPong", "baseball", "volleyball", "shotPut", "bowlingBall"]);
  const s = makeSettings();
  for (const preset of PRESETS) {
    const v = mainValues(withPreset(s, preset.key));
    close(v.howHeavy, preset.mass, { abs: 1e-12 });
    close(v.size, preset.diameterCm, { abs: 1e-12 });
  }
  assert.deepEqual(s, makeSettings());
});

test("setMainValue rejects bad text", () => {
  const s = makeSettings();
  for (const text of ["abc", "", "1e999"]) {
    assert.deepEqual(withMainValue(s, "speed", text), { error: `'${text}' is not a number` });
  }
  assert.deepEqual(withMainValue(s, "speed", "-5"), { error: "speed can't be negative" });
  assert.deepEqual(withMainValue(s, "startHeight", "-1"), { error: "starting height can't be below the ground" });
  assert.deepEqual(withMainValue(s, "size", "-1"), { error: "size can't be negative" });
  assert.deepEqual(withMainValue(s, "howHeavy", "0"), { error: "how heavy must be more than 0 kg" });
  assert.deepEqual(withMainValue(s, "density", "-1"), { error: "density can't be negative" });
});

test("zero size or density means no drag", () => {
  for (const key of ["size", "density"]) {
    const result = buildFlights(edited([[key, "0"]]));
    assert.ok(result.flights, result.error);
    close(result.flights[1].range, result.flights[0].range, { abs: 1e-12, rel: 0 });
  }
});

test("water still lands", () => {
  const result = buildFlights(edited([["density", "1000"], ["startHeight", "2"]]));
  assert.ok(result.flights, result.error);
  assert.ok(result.flights[1].dt < 0.001);
  close(result.flights[1].y.at(-1), 0, { abs: 1e-9 });
});

test("too-long flight refused", () => {
  const fast = buildFlights(edited([["speed", "20000"]]));
  assert.ok(fast.error.startsWith("Path A: that flight would last"), fast.error);
  const thick = buildFlights(edited([["density", "100000"], ["startHeight", "1000"]], withPreset(makeSettings(), "pingPong")));
  assert.ok(thick.error.endsWith(THICK_FLUID_MESSAGE), thick.error);
  assert.ok(thick.error.startsWith("Path B: "));
});

test("main view errors drop the path name", () => {
  const result = buildFlights(edited([["speed", "20000"]]), 0.001, { withPath: false });
  assert.ok(result.error.startsWith("that flight would last"), result.error);
});

test("build gives flights and no-air ghost times", () => {
  const result = buildFlights(makeSettings());
  assert.equal(result.flights.length, 2);
  assert.equal(result.flights[0].drag, 0);
  assert.ok(result.flights[1].drag > 0);
  assert.ok(result.flights[1].range < result.flights[0].range, "air makes the ball land shorter");
  close(result.ghostTimes[0], (2 * 20 * Math.sin(Math.PI / 4)) / 9.8);
});

test("full controls start from main settings", () => {
  const s = edited([["speed", "30"]]);
  assert.ok(s.paths[0].launch.v0 === 30 && s.paths[1].launch.v0 === 30);
});

test("full-control edits are per path", () => {
  const s = makeSettings();
  const a = withPathValue(s, 0, "angleDeg", "60").settings;
  assert.equal(a.paths[0].launch.angleDeg, 60);
  assert.equal(a.paths[1].launch.angleDeg, 45);
  const b = withPathValue(withPathValue(s, 1, "vx", "10").settings, 1, "vy", "5").settings;
  close(launchVx(b.paths[1].launch), 10);
  close(launchVy(b.paths[1].launch), 5);
  close(b.paths[1].launch.v0, Math.hypot(10, 5));
  const c = withAirValue(s, 1, "d", "10").settings;
  assert.equal(c.paths[1].air.area, areaFromDiameterCm(10));
  assert.equal(withAirValue(s, 0, "area", "0.01").settings.paths[0].air.area, 0.01);
  assert.equal(withPathValue(s, 0, "x0", "3").settings.paths[0].launch.x0, 3);
  assert.deepEqual(withPathValue(s, 0, "v0", "abc"), { error: "'abc' is not a number" });
});

test("full-control air errors name the path", () => {
  const s = makeSettings();
  assert.deepEqual(withAirValue(s, 1, "mass", "0"), { error: "Path B: mass must be bigger than 0 kg (a baseball is 0.145)" });
  assert.deepEqual(withAirValue(s, 0, "d", "-2"), { error: "Path A: the ball's diameter can't be negative" });
  assert.deepEqual(withAirValue(s, 0, "rho", "x"), { error: "Path A: 'x' is not a number" });
});

test("air on and path B on", () => {
  const s = makeSettings();
  assert.equal(withAirOn(s, 0, true).paths[0].air.on, true);
  assert.equal(s.paths[0].air.on, false);
  assert.equal(withPathBOn(s, false).pathBOn, false);
});

test("gravity", () => {
  const s = makeSettings();
  assert.deepEqual(withGravity(s, "0"), { error: "gravity must be a positive number" });
  assert.deepEqual(withGravity(s, "moon"), { error: "gravity: 'moon' is not a number" });
  assert.equal(withGravity(s, "1.6").settings.g, 1.6);
});

test("hidden path B is still checked", () => {
  const hidden = withPathBOn(makeSettings(), false);
  const s = withPathValue(hidden, 1, "v0", "20000").settings;
  const result = buildFlights(s);
  assert.ok(result.error.startsWith("Path B: "), result.error);
});

test("a hidden path's start height isn't checked (like Python)", () => {
  const hidden = withPathBOn(makeSettings(), false);
  const s = withPathValue(hidden, 1, "y0", "-3").settings;
  assert.ok(buildFlights(s).flights);
});
