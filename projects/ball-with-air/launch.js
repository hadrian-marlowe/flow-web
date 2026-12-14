// The starting numbers for one path, as typed into the boxes on screen.
//
// This is the JavaScript copy of flow-project's `src/flow_project/launch.py`.
//
// A launch velocity is one arrow. You can describe it two ways:
//   - by its length and direction: v0 (speed) and θ (angle above the ground), or
//   - by its sideways and upward parts: vx and vy.
// Both describe the same arrow, so changing one pair changes the other pair.
// This file keeps the two pairs in step, and checks typed numbers make sense.

import { chooseDt, dragPerMass, exactFlightTime, terminalSpeed } from "./physics.js";

// ---------------------------------------------------------------------------
// SETTINGS
// ---------------------------------------------------------------------------
export const MAX_SAMPLES = 2_000_000; // longest flight we'll simulate, in time slices
// ---------------------------------------------------------------------------

const DEG_TO_RAD = Math.PI / 180; // same numbers as Python's math.radians / math.degrees
const RAD_TO_DEG = 180 / Math.PI;

/** Where and how one ball is thrown: {x0, y0, v0, angleDeg} (m, m, m/s, degrees). */
export function makeLaunch(overrides = {}) {
  return { x0: 0, y0: 0, v0: 20, angleDeg: 45, ...overrides };
}

/** Sideways part of the launch velocity, m/s. */
export function launchVx(launch) {
  return launch.v0 * Math.cos(launch.angleDeg * DEG_TO_RAD); // PHYSICS: vx = v0 cos θ
}

/** Upward part of the launch velocity, m/s. */
export function launchVy(launch) {
  return launch.v0 * Math.sin(launch.angleDeg * DEG_TO_RAD); // PHYSICS: vy = v0 sin θ
}

/** Typed vx and vy: a new launch with the matching speed and angle. */
export function fromComponents(launch, vx, vy) {
  return {
    ...launch,
    v0: Math.hypot(vx, vy), // PHYSICS: v0 = √(vx² + vy²)
    angleDeg: Math.atan2(vy, vx) * RAD_TO_DEG, // PHYSICS: θ = angle of (vx, vy)
  };
}

/** All six numbers, keyed by the name of their box. */
export function launchValues(launch) {
  return { x0: launch.x0, y0: launch.y0, v0: launch.v0, angleDeg: launch.angleDeg, vx: launchVx(launch), vy: launchVy(launch) };
}

// A plain number the way Python's float() reads one: optional sign, digits with
// an optional decimal point, optional exponent. ("0x10", "Infinity" and "" are not.)
const NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;

/** Turn what was typed in a box into a number, or null if it isn't one. */
export function parseNumber(text) {
  const trimmed = String(text).trim();
  if (!NUMBER.test(trimmed)) return null;
  const value = Number(trimmed);
  // numbers too big to store (like 1e400) are not useful numbers here
  return Number.isFinite(value) ? value : null;
}

/** A plain-English problem with this launch, or null if it's fine. */
export function validateLaunch(launch) {
  if (launch.y0 < 0) return "start height can't be below the ground";
  if (launch.v0 < 0) return "speed can't be negative";
  return null;
}

/**
 * A plain-English problem with one path's air settings, or null if fine.
 * Checked even when air is off, so a typo is caught as soon as it is typed.
 * Any density of 0 or more is allowed: any environment works.
 */
export function validateAir(air) {
  if (air.rho < 0) return "density ρ can't be negative (sea-level air is 1.2 kg/m³)";
  if (air.area < 0) return "the ball's area (and diameter) can't be negative";
  if (air.cd < 0) return "drag coefficient C_d can't be negative (a smooth ball is about 0.47)";
  if (!(air.mass > 0)) return "mass must be bigger than 0 kg (a baseball is 0.145)";
  return null;
}

/** A plain-English problem with gravity or the axes, or null if fine. */
export function validateWorld(g, xmin, xmax, ymin, ymax) {
  if (!(g > 0)) return "gravity must be a positive number";
  if (!(xmax > xmin)) return "x max must be bigger than x min";
  if (!(ymax > ymin)) return "y max must be bigger than y min";
  return null;
}

/** A message if this flight would take too many time slices to simulate. */
export function validateFlightSize(launch, g, dt) {
  const flightTime = exactFlightTime(Math.abs(launch.v0), launch.angleDeg, g, Math.max(launch.y0, 0));
  if (flightTime / dt > MAX_SAMPLES) {
    return `that flight would last ${flightTime.toFixed(0)} s, too long to simulate. Try a smaller speed or bigger gravity`;
  }
  return null;
}

export const THICK_FLUID_MESSAGE =
  "that flight needs too many time slices: the fluid is very thick for this ball. " +
  "Try less density, a heavier ball, or a lower start";

/**
 * A message if air this thick would need too many time slices.
 *
 * In a thick fluid the time slice gets very small (see `chooseDt`) and the ball
 * falls very slowly, so the flight can need millions of slices. The ball can
 * never fall faster than the larger of its launch speed and its terminal speed,
 * so falling from y0 takes at least y0 / that speed. If even that shortest time
 * needs too many slices, say so before trying.
 */
export function validateDragStep(launch, air, g, dt) {
  const drag = dragPerMass(air);
  if (drag === 0) return null;
  const slice = chooseDt(dt, drag, Math.abs(launch.v0), g);
  const fastest = Math.max(Math.abs(launch.v0), terminalSpeed(air, g));
  const shortestTime = Math.max(launch.y0, 0) / fastest;
  if (shortestTime / slice > MAX_SAMPLES) return THICK_FLUID_MESSAGE;
  return null;
}
