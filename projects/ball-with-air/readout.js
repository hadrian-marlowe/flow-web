// Numbers for the screen: axis limits, the no-air ×, the readout tables and
// the buoyancy warning. No drawing happens here, so every rule can be tested.
//
// Partly a JavaScript copy of flow-project's `src/flow_project/animate.py`.

import { buoyancyRatio, dragForce, exactPosition, weight } from "./physics.js";
import { PATH_NAMES } from "./settings.js";

// ---------------------------------------------------------------------------
// SETTINGS
// ---------------------------------------------------------------------------
export const EDGE_ROOM = 0.02; // auto-fit leaves this fraction of room past the flight's edges
export const LABEL_FLIP = 0.75; // numbers jump to the ball's left past this fraction of the width
export const BUOYANCY_WARN = 0.05; // warn when buoyancy is more than 5% of the ball's weight
// ---------------------------------------------------------------------------

const DASH = "—"; // shown for a hidden path, or a number that doesn't apply

const maxOf = (values) => values.reduce((a, b) => Math.max(a, b), -Infinity);
const minOf = (values) => values.reduce((a, b) => Math.min(a, b), Infinity);

/** [xmin, xmax, ymin, ymax] that fit every flight, never narrower than 1 m. */
export function autoLimits(flights) {
  const lo = minOf(flights.map((f) => minOf(f.x)));
  const hi = maxOf(flights.map((f) => maxOf(f.x)));
  let xmin, xmax;
  if (hi - lo < 1e-9) {
    // Every ball stays at one x (straight up or down): centre it.
    xmin = lo - 0.5;
    xmax = lo + 0.5;
  } else {
    xmin = lo < 0 ? 1.1 * lo : 0;
    xmax = hi > 0 ? 1.1 * hi : 0;
    if (xmax - xmin < 1) xmax = xmin + 1;
    // Leave a sliver of room so a ball sitting on an edge isn't cut in half
    const width = xmax - xmin;
    xmin = Math.min(xmin, lo - EDGE_ROOM * width);
    xmax = Math.max(xmax, hi + EDGE_ROOM * width);
  }
  const ymax = Math.max(1.25 * maxOf(flights.map((f) => f.maxHeight)), 1);
  return [xmin, xmax, -EDGE_ROOM * ymax, ymax];
}

/** Which side of the ball its numbers go, so they stay inside the plot. */
export function labelSide(x, xmin, xmax) {
  return x > xmin + LABEL_FLIP * (xmax - xmin) ? "left" : "right";
}

/**
 * Where the no-air equation r(t) puts ball i's ghost × right now. While the
 * ball flies, the × uses the same moment as the ball's stored sample. Once the
 * ghost's own (no-air) flight time has passed, the × stays on its landing spot.
 */
export function exactPoint(playback, i, launch, g) {
  const s = playback.state(i);
  const t = Math.min(s.landed ? playback.t : s.t, playback.ghostTime(i));
  const [x, y] = exactPosition(t, launch.v0, launch.angleDeg, g, launch.y0, launch.x0);
  return [x, Math.max(y, 0)]; // the × never goes below the ground
}

/** Distance in metres between the simulated ball and its no-air × (the "sim−eq" row). */
export function gap(playback, i, launch, g) {
  const s = playback.state(i);
  const [ex, ey] = exactPoint(playback, i, launch, g);
  return Math.hypot(s.x - ex, s.y - ey);
}

/** How far path i would go with no air (where its ghost × lands). */
export function noAirRange(playback, i, launch, g) {
  const [x] = exactPosition(playback.ghostTime(i), launch.v0, launch.angleDeg, g, launch.y0, launch.x0);
  return x - launch.x0;
}

/** One path's air numbers for the readout: drag now, drag ÷ weight, distance lost, time slice. */
export function airReadout(state, flight, air, g, noAirRangeM) {
  if (!air.on) return { dragN: null, dragPerWeight: null, lostM: 0, lostPct: 0, dt: flight.dt };
  const dragN = dragForce(air, state.speed); // the formula lives in physics.js
  // Ranges can be negative for throws to the left, so compare distances.
  const lost = Math.abs(noAirRangeM) - Math.abs(flight.range);
  // A straight-up throw has no range; cos 90° leaves a crumb like 4e-15 m.
  const pct = Math.abs(noAirRangeM) > 1e-9 ? (100 * lost) / Math.abs(noAirRangeM) : 0;
  return { dragN, dragPerWeight: dragN / weight(air, g), lostM: lost, lostPct: pct, dt: flight.dt };
}

/** The buoyancy notes to show under the sim (empty when every path is fine). */
export function buoyancyWarnings(settings, { withPath = false } = {}) {
  const notes = [];
  settings.paths.forEach(({ air }, i) => {
    const visible = i === 0 || settings.pathBOn;
    if (!visible || !air.on) return;
    const ratio = buoyancyRatio(air);
    if (ratio <= BUOYANCY_WARN) return;
    const note = `This sim leaves out buoyancy, so these results are off by about ${Math.round(ratio * 100)}%.`;
    notes.push(withPath ? `Path ${PATH_NAMES[i]}: ${note}` : note);
  });
  return withPath ? notes : [...new Set(notes)];
}

// --- number formatting ------------------------------------------------------------

/** x with `digits` decimals ("-0.0" shows as "0.0"). */
function fixed(x, digits) {
  const text = x.toFixed(digits);
  return /^-0\.?0*$/.test(text) ? text.slice(1) : text;
}

/** Python's "{:.<p>g}" format: p significant digits, no trailing zeros. */
export function pyFormatG(x, p = 6) {
  if (x === 0) return "0";
  const [mantissa, expText] = x.toExponential(p - 1).split("e");
  const exp = Number(expText);
  const strip = (s) => (s.includes(".") ? s.replace(/0+$/, "").replace(/\.$/, "") : s);
  if (exp >= -4 && exp < p) return strip(x.toFixed(Math.max(p - 1 - exp, 0)));
  return `${strip(mantissa)}e${exp < 0 ? "-" : "+"}${String(Math.abs(exp)).padStart(2, "0")}`;
}

/** Python's "{:.0e}" format, e.g. 0.001 → "1e-03". */
function pyFormatE0(x) {
  const [mantissa, expText] = x.toExponential(0).split("e");
  const exp = Number(expText);
  return `${mantissa}e${exp < 0 ? "-" : "+"}${String(Math.abs(exp)).padStart(2, "0")}`;
}

// --- the two readout tables -------------------------------------------------------

const cellsOf = (items, digits, pick) => items.map((it) => (it ? fixed(pick(it), digits) : DASH));

/**
 * The main view's readout: distance, height, speed and time, one cell per path.
 * states[i] is Playback.state(i), or null for a hidden path; x0s[i] is where it started.
 */
export function mainReadoutRows(states, x0s) {
  return [
    { label: "distance (m)", cells: states.map((s, i) => (s ? fixed(s.x - x0s[i], 1) : DASH)) },
    { label: "height (m)", cells: cellsOf(states, 1, (s) => s.y) },
    { label: "speed (m/s)", cells: cellsOf(states, 1, (s) => s.speed) },
    { label: "time (s)", cells: cellsOf(states, 2, (s) => s.t) },
  ];
}

/**
 * The full controls' readout: every row of the Python window's table, labelled
 * with the word and the symbol. extras[i] is airReadout(...) for path i (or null).
 */
export function fullReadoutRows(states, flights, gaps, extras) {
  const rows = [
    { label: "distance (x) m", cells: cellsOf(states, 1, (s) => s.x) },
    { label: "height (y) m", cells: cellsOf(states, 1, (s) => s.y) },
    { label: "horizontal speed (vx) m/s", cells: cellsOf(states, 1, (s) => s.vx) },
    { label: "vertical speed (vy) m/s", cells: cellsOf(states, 1, (s) => s.vy) },
    { label: "speed (v) m/s", cells: cellsOf(states, 1, (s) => s.speed) },
    { label: "range m", cells: cellsOf(flights, 1, (f) => f.range) },
    { label: "max height m", cells: cellsOf(flights, 1, (f) => f.maxHeight) },
    { label: "flight time s", cells: cellsOf(flights, 2, (f) => f.flightTime) },
  ];
  if (extras) {
    rows.push(
      { label: "drag force N", cells: extras.map((r) => (r && r.dragN !== null ? fixed(r.dragN, 3) : DASH)) },
      { label: "drag ÷ weight", cells: extras.map((r) => (r && r.dragPerWeight !== null ? fixed(r.dragPerWeight, 2) : DASH)) },
      { label: "lost m", cells: extras.map((r) => (r ? `${fixed(r.lostM, 1)} ${fixed(r.lostPct, 0)}%` : DASH)) },
      { label: "time slice (dt) s", cells: extras.map((r) => (r ? pyFormatE0(r.dt) : DASH)) },
    );
  }
  rows.push({ label: "sim−eq (m)", cells: gaps.map((v) => (v === null ? DASH : fixed(v, 3))) });
  return rows;
}
