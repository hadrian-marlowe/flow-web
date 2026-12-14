// Tests for readout.js: axis limits, the no-air ×, the readout tables and the
// buoyancy warning. Python tests from tests/test_animate.py are ported by name.
import { test } from "node:test";
import assert from "node:assert/strict";
import { close } from "./helpers.js";
import { exactFlightTime, makeAir, simulate, dragPerMass } from "../projects/ball-with-air/physics.js";
import { launchVx, makeLaunch } from "../projects/ball-with-air/launch.js";
import { Playback } from "../projects/ball-with-air/playback.js";
import { makeSettings, withMainValue, withPreset, withAirOn } from "../projects/ball-with-air/settings.js";
import {
  BUOYANCY_WARN, airReadout, autoLimits, buoyancyWarnings, exactPoint, fullReadoutRows, gap, labelSide,
  mainReadoutRows, noAirRange, pyFormatG,
} from "../projects/ball-with-air/readout.js";

const maxOf = (a) => Math.max(...a);
const minOf = (a) => Math.min(...a);
const row = (rows, label) => rows.find((r) => r.label === label);

test("autoLimitsFitBothFlights", () => {
  const fl = [simulate({ speed: 20, angleDeg: 45 }), simulate({ speed: 20, angleDeg: 30, startHeight: 5 })];
  const [xmin, xmax, ymin, ymax] = autoLimits(fl);
  assert.ok(-0.05 * xmax < xmin && xmin < 0 && -0.05 * ymax < ymin && ymin < 0);
  close(xmax, 1.1 * maxOf(fl.map((f) => maxOf(f.x))));
  close(ymax, 1.25 * maxOf(fl.map((f) => f.maxHeight)));
});

test("autoLimitsNegativeX", () => {
  const flight = simulate({ speed: 20, angleDeg: 135 });
  const [xmin, xmax] = autoLimits([flight]);
  close(xmin, 1.1 * minOf(flight.x));
  assert.ok(xmax > 0 && xmax < 0.05 * Math.abs(xmin));
});

test("autoLimitsNeverCollapse", () => {
  let [xmin, xmax, ymin, ymax] = autoLimits([simulate({ speed: 20, angleDeg: 90 })]);
  assert.ok(xmax - xmin >= 1 && xmin < 0 && 0 < xmax);
  [xmin, xmax, ymin, ymax] = autoLimits([simulate({ speed: 20, angleDeg: 0 })]);
  assert.ok(xmax - xmin >= 1 && ymax - ymin >= 1);
});

test("straight up is centred", () => {
  const f = simulate({ speed: 20, angleDeg: 90 });
  const [xmin, xmax] = autoLimits([f]);
  close(xmax - xmin, 1, { abs: 1e-9 });
  close((xmin + xmax) / 2, f.x[0], { abs: 1e-9 });
});

test("labelSideUsesVisibleRange", () => {
  assert.equal(labelSide(10, 0, 100), "right");
  assert.equal(labelSide(80, 0, 100), "left");
  assert.equal(labelSide(-5, -40, 0), "left");
});

test("formatReadoutTable", () => {
  const f = simulate({ speed: 20, angleDeg: 45 });
  const p = new Playback([f]);
  p.jumpTo(1.0);
  const rows = fullReadoutRows([p.state(0), null], [f, null], [0.0004, null]);
  assert.deepEqual(row(rows, "horizontal speed (vx) m/s").cells, ["14.1", "—"]);
  assert.equal(row(rows, "sim−eq (m)").cells[0], "0.000");
});

test("readoutTableHasNewRowsInOrder", () => {
  const fl = [simulate({ speed: 20, angleDeg: 45 }), simulate({ speed: 20, angleDeg: 45, drag: 0.02 })];
  const p = new Playback(fl);
  p.jumpTo(1.0);
  const extras = [
    { dragN: null, dragPerWeight: null, lostM: 0, lostPct: 0, dt: 0.001 },
    { dragN: 0.512, dragPerWeight: 0.36, lostM: 7.3, lostPct: 18, dt: 0.001 },
  ];
  const rows = fullReadoutRows([p.state(0), p.state(1)], fl, [0, 1], extras);
  assert.deepEqual(rows.map((r) => r.label), [
    "distance (x) m", "height (y) m", "horizontal speed (vx) m/s", "vertical speed (vy) m/s", "speed (v) m/s",
    "range m", "max height m", "flight time s", "drag force N", "drag ÷ weight", "lost m", "time slice (dt) s",
    "sim−eq (m)",
  ]);
  assert.deepEqual(row(rows, "drag force N").cells, ["—", "0.512"]);
  assert.equal(row(rows, "drag ÷ weight").cells[1], "0.36");
  assert.equal(row(rows, "lost m").cells[1], "7.3 18%");
  assert.equal(row(rows, "time slice (dt) s").cells[1], "1e-03");
});

test("full readout ends with sim−eq", () => {
  const f = simulate({ speed: 20, angleDeg: 45 });
  const rows = fullReadoutRows([new Playback([f]).state(0)], [f], [0]);
  assert.equal(rows.at(-1).label, "sim−eq (m)");
});

// --- the no-air × -------------------------------------------------------------

function airPlayback(launch, drag) {
  const flight = simulate({ speed: launch.v0, angleDeg: launch.angleDeg, startHeight: launch.y0, startX: launch.x0, drag });
  const ghost = exactFlightTime(launch.v0, launch.angleDeg, 9.8, launch.y0);
  return new Playback([flight], { ghostTimes: [ghost] });
}

test("crossMatchesEquationAndGapIsTiny", () => {
  const launch = makeLaunch();
  const p = new Playback([simulate({ speed: 20, angleDeg: 45 })]);
  p.jumpTo(1.2);
  assert.ok(gap(p, 0, launch, 9.8) < 0.01 * Math.abs(p.state(0).x) + 1e-6);
  close(exactPoint(p, 0, launch, 9.8)[0], p.state(0).x, { abs: 0.05 });
});

test("ghostCrossLandsAndStaysOnGround", () => {
  const launch = makeLaunch();
  const p = airPlayback(launch, 0.05);
  p.jumpTo(p.endTime);
  const [ex, ey] = exactPoint(p, 0, launch, 9.8);
  const range = launchVx(launch) * exactFlightTime(launch.v0, launch.angleDeg, 9.8, launch.y0);
  close(ey, 0, { abs: 1e-9 });
  close(ex, launch.x0 + range, { rel: 1e-6 });
  close(gap(p, 0, launch, 9.8), Math.abs(ex - p.flights[0].x.at(-1)), { rel: 1e-6 });
  close(noAirRange(p, 0, launch, 9.8), range, { rel: 1e-6 });
});

test("ghostNeverBelowGroundForSlowDrop", () => {
  const launch = makeLaunch({ v0: 0, angleDeg: 0, y0: 20 });
  const p = airPlayback(launch, 0.5);
  assert.ok(p.flights[0].flightTime > p.ghostTime(0));
  p.jumpTo(p.endTime);
  const [, cy] = exactPoint(p, 0, launch, 9.8);
  assert.ok(cy >= 0);
  close(cy, 0, { abs: 1e-9 });
});

test("airOffGapIsOnlyTheTimeSliceError", () => {
  const launch = makeLaunch();
  const f = simulate({ speed: 20, angleDeg: 45 });
  const p = new Playback([f]);
  for (const t of [0.3, 0.9, 1.5, 2.1, 2.7]) {
    p.jumpTo(t);
    assert.ok(gap(p, 0, launch, 9.8) <= 0.5 * 9.8 * 0.001 * p.state(0).t * 1.01 + 1e-9);
  }
  p.jumpTo(f.flightTime + 0.5);
  assert.ok(gap(p, 0, launch, 9.8) < 0.02);
});

// --- air readout --------------------------------------------------------------

test("airReadoutValues", () => {
  const air = makeAir({ on: true });
  const p = new Playback([simulate({ speed: 20, angleDeg: 0, startHeight: 10, drag: dragPerMass(air) })]);
  const state = p.state(0);
  const r = airReadout(state, p.flights[0], air, 9.8, 30);
  close(r.dragN, 0.5 * 1.2 * 0.47 * air.area * 400);
  close(r.dragPerWeight, r.dragN / (0.145 * 9.8));
  close(r.lostM, 30 - p.flights[0].range);
  close(r.lostPct, (100 * r.lostM) / 30);
  close(r.dt, 0.001);
  const off = airReadout(state, p.flights[0], makeAir({ on: false }), 9.8, 30);
  assert.ok(off.dragN === null && off.dragPerWeight === null && off.lostM === 0);
});

test("straightUpThrowWithAirLosesNoPercent", () => {
  const air = makeAir({ on: true });
  const f = simulate({ speed: 20, angleDeg: 90, drag: dragPerMass(air) });
  const r = airReadout(new Playback([f]).state(0), f, air, 9.8, 4e-15);
  assert.equal(r.lostPct, 0);
});

// --- main readout ---------------------------------------------------------------

test("main readout labels", () => {
  const f = simulate({ speed: 20, angleDeg: 45 });
  const rows = mainReadoutRows([new Playback([f]).state(0), null], [0, 0]);
  assert.deepEqual(rows.map((r) => r.label), ["distance (m)", "height (m)", "speed (m/s)", "time (s)"]);
  assert.deepEqual(rows.map((r) => r.cells[1]), ["—", "—", "—", "—"]);
  assert.deepEqual(rows.map((r) => r.cells[0]), ["0.0", "0.0", "20.0", "0.00"]);
});

test("main readout distance is measured from the start", () => {
  const f = simulate({ speed: 20, angleDeg: 45, startX: 3 });
  const p = new Playback([f]);
  p.jumpTo(99);
  assert.equal(mainReadoutRows([p.state(0)], [3])[0].cells[0], (f.x.at(-1) - 3).toFixed(1));
});

test("no-flight readout fills", () => {
  const f = simulate({ speed: 20, angleDeg: 0 });
  const rows = mainReadoutRows([new Playback([f]).state(0)], [0]);
  for (const r of rows) assert.match(r.cells[0], /^\d+\.\d+$/);
  assert.equal(rows[0].cells[0], "0.0");
});

// --- buoyancy warning -----------------------------------------------------------

const withMain = (s, key, text) => withMainValue(s, key, text).settings;

test("buoyancy warning", () => {
  assert.equal(BUOYANCY_WARN, 0.05);
  assert.deepEqual(buoyancyWarnings(makeSettings()), []);
  const volley = withPreset(makeSettings(), "volleyball");
  assert.deepEqual(buoyancyWarnings(withMain(volley, "density", "2.5")), []);
  assert.deepEqual(buoyancyWarnings(withMain(volley, "density", "3")),
    ["This sim leaves out buoyancy, so these results are off by about 5%."]);
  const water = buoyancyWarnings(withMain(makeSettings(), "density", "1000"));
  assert.equal(water.length, 1);
  assert.ok(water[0].includes("146%"), water[0]);
  assert.deepEqual(buoyancyWarnings(withMain(volley, "density", "3"), { withPath: true }),
    ["Path B: This sim leaves out buoyancy, so these results are off by about 5%."]);
});

test("buoyancy warning: a path with air off never warns, and main view shows one note for both", () => {
  const both = withAirOn(withMain(makeSettings(), "density", "1000"), 0, true);
  assert.equal(buoyancyWarnings(both, { withPath: true }).length, 2);
  assert.equal(buoyancyWarnings(both).length, 1);
  assert.equal(buoyancyWarnings({ ...both, pathBOn: false }, { withPath: true }).length, 1);
});

// --- number formatting like Python's {:g} -------------------------------------------

test("pyFormatG matches Python", () => {
  const cases = [[20, 6, "20"], [14.142, 6, "14.142"], [0.004300840342764428, 4, "0.004301"], [0.01, 4, "0.01"],
    [0.00121, 3, "0.00121"], [1000000, 6, "1e+06"], [0.00001234, 3, "1.23e-05"], [0, 6, "0"], [-3, 6, "-3"], [9.8, 6, "9.8"]];
  for (const [x, p, want] of cases) assert.equal(pyFormatG(x, p), want, `${x}`);
});
