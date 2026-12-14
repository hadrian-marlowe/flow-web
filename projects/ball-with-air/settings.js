// The page's settings: the one set of numbers that both the main view and the
// full controls work from, and the step that turns them into flights.
//
// There are always two paths, like the Python window:
//   Path A starts as the ball with NO air, Path B as the same ball WITH air.
// The main view's six boxes write to both paths at once (it's one ball thrown
// twice). The full controls can change each path on its own.
//
// Every "with…" function returns a NEW settings object, or {error} if the
// typed text isn't usable. The old settings are never changed, so a page can
// keep the last good numbers when something is wrong.

import { DEFAULT_CD, DEFAULT_DIAMETER_CM, DEFAULT_MASS, DEFAULT_RHO, areaFromDiameterCm, chooseDt,
  diameterCmFromArea, dragPerMass, exactFlightTime, makeAir, simulate } from "./physics.js";
import { MAX_SAMPLES, THICK_FLUID_MESSAGE, fromComponents, launchVx, launchVy, makeLaunch, parseNumber,
  validateAir, validateDragStep, validateFlightSize, validateLaunch, validateWorld } from "./launch.js";

// ---------------------------------------------------------------------------
// SETTINGS — what the page starts with
// ---------------------------------------------------------------------------

// The ball buttons. Each sets the ball's mass (kg) and diameter (cm).
export const PRESETS = [
  { key: "pingPong", label: "ping-pong ball", mass: 0.0027, diameterCm: 4.0 }, // small, light
  { key: "baseball", label: "baseball", mass: 0.145, diameterCm: 7.4 }, // medium
  { key: "volleyball", label: "volleyball", mass: 0.27, diameterCm: 21 }, // big, light
  { key: "shotPut", label: "shot put", mass: 7.26, diameterCm: 12 }, // small, heavy
  { key: "bowlingBall", label: "bowling ball", mass: 7.26, diameterCm: 21.8 }, // big, heavy
];

const START = {
  speed: 20, // m/s
  angle: 45, // degrees above the ground
  startHeight: 0, // m
  g: 9.8, // m/s², Earth
};

// ---------------------------------------------------------------------------
// End of settings.
// ---------------------------------------------------------------------------

export const PATH_NAMES = ["A", "B"];

// The six main-view boxes, in order: key, label shown, unit shown.
export const MAIN_FIELDS = [
  { key: "speed", label: "speed", unit: "m/s" },
  { key: "angle", label: "angle", unit: "°" },
  { key: "size", label: "size", unit: "cm" },
  { key: "howHeavy", label: "how heavy", unit: "kg" },
  { key: "density", label: "density", unit: "kg/m³" },
  { key: "startHeight", label: "starting height", unit: "m" },
];
export const MAIN_KEYS = MAIN_FIELDS.map((f) => f.key);

/** The starting settings: a baseball thrown at 20 m/s, 45°, once with no air (A) and once with air (B). */
export function makeSettings() {
  const launch = () => makeLaunch({ x0: 0, y0: START.startHeight, v0: START.speed, angleDeg: START.angle });
  const air = (on) => makeAir({ on, rho: DEFAULT_RHO, area: areaFromDiameterCm(DEFAULT_DIAMETER_CM), cd: DEFAULT_CD, mass: DEFAULT_MASS });
  return {
    paths: [{ launch: launch(), air: air(false) }, { launch: launch(), air: air(true) }],
    g: START.g,
    pathBOn: true,
  };
}

/** The six main-view numbers. Read from Path B, the ball with air. */
export function mainValues(s) {
  const { launch, air } = s.paths[1];
  return {
    speed: launch.v0,
    angle: launch.angleDeg,
    size: diameterCmFromArea(air.area),
    howHeavy: air.mass,
    density: air.rho,
    startHeight: launch.y0,
  };
}

// What each main-view box checks, and where its number goes in BOTH paths.
const MAIN_RULES = {
  speed: { bad: (v) => v < 0, message: "speed can't be negative", set: (p, v) => { p.launch.v0 = v; } },
  angle: { bad: () => false, set: (p, v) => { p.launch.angleDeg = v; } },
  size: { bad: (v) => v < 0, message: "size can't be negative", set: (p, v) => { p.air.area = areaFromDiameterCm(v); } },
  howHeavy: { bad: (v) => v <= 0, message: "how heavy must be more than 0 kg", set: (p, v) => { p.air.mass = v; } },
  density: { bad: (v) => v < 0, message: "density can't be negative", set: (p, v) => { p.air.rho = v; } },
  startHeight: { bad: (v) => v < 0, message: "starting height can't be below the ground", set: (p, v) => { p.launch.y0 = v; } },
};

/** A main-view box was typed in: the new settings (both paths changed), or {error}. */
export function withMainValue(s, key, text) {
  const value = parseNumber(text);
  if (value === null) return { error: `'${text}' is not a number` };
  const rule = MAIN_RULES[key];
  if (rule.bad(value)) return { error: rule.message };
  const next = structuredClone(s);
  for (const path of next.paths) rule.set(path, value); // each path keeps its own "air on" and C_d
  return { settings: next };
}

/** A ball button: both paths get that ball's mass and size. */
export function withPreset(s, key) {
  const preset = PRESETS.find((p) => p.key === key);
  const next = structuredClone(s);
  for (const path of next.paths) {
    path.air.mass = preset.mass;
    path.air.area = areaFromDiameterCm(preset.diameterCm);
  }
  return next;
}

// --- full controls: one path at a time -------------------------------------------

/** A launch box in the full controls (x0, y0, v0, angleDeg, vx, vy). v0/θ and vx/vy are linked. */
export function withPathValue(s, i, key, text) {
  const value = parseNumber(text);
  if (value === null) return { error: `'${text}' is not a number` };
  const next = structuredClone(s);
  const launch = next.paths[i].launch;
  if (key === "vx") next.paths[i].launch = fromComponents(launch, value, launchVy(launch));
  else if (key === "vy") next.paths[i].launch = fromComponents(launch, launchVx(launch), value);
  else launch[key] = value;
  return { settings: next };
}

/** An air box in the full controls (rho, d, area, cd, mass). d and area are linked. */
export function withAirValue(s, i, key, text) {
  const name = `Path ${PATH_NAMES[i]}: `;
  const value = parseNumber(text);
  if (value === null) return { error: `${name}'${text}' is not a number` };
  const next = structuredClone(s);
  const air = next.paths[i].air;
  if (key === "d") {
    if (value < 0) return { error: `${name}the ball's diameter can't be negative` };
    air.area = areaFromDiameterCm(value); // d and A are linked: this rewrites A
  } else {
    air[key] = value;
  }
  const problem = validateAir(air);
  return problem ? { error: name + problem } : { settings: next };
}

/** An "air on" tick box. The numbers stay; only on/off changes. */
export function withAirOn(s, i, on) {
  const next = structuredClone(s);
  next.paths[i].air.on = on;
  return next;
}

/** The gravity box (Earth / Moon / Mars / Jupiter buttons type into it). */
export function withGravity(s, text) {
  const value = parseNumber(text);
  if (value === null) return { error: `gravity: '${text}' is not a number` };
  const problem = validateWorld(value, 0, 1, 0, 1);
  if (problem) return { error: problem };
  return { settings: { ...structuredClone(s), g: value } };
}

/** The "show path B" tick box. */
export function withPathBOn(s, on) {
  return { ...structuredClone(s), pathBOn: on };
}

// --- turning settings into flights ---------------------------------------------

/**
 * Check every path and simulate it. Returns {flights, ghostTimes} or {error}.
 *
 * The same checks, in the same order, as the Python window's Play button.
 * Even a hidden path is simulated (so showing it is instant), so its size is
 * always checked. ghostTimes[i] is when path i's no-air × lands.
 * withPath: false leaves "Path A: " off the message (the main view, where both
 * paths share the same numbers).
 */
export function buildFlights(s, dt = 0.001, { withPath = true } = {}) {
  const visible = [true, s.pathBOn];
  const flights = [];
  for (let i = 0; i < s.paths.length; i++) {
    const { launch, air } = s.paths[i];
    const name = withPath ? `Path ${PATH_NAMES[i]}: ` : "";
    const problem =
      (visible[i] ? validateLaunch(launch) : null) ||
      validateFlightSize(launch, s.g, dt) ||
      validateAir(air) ||
      validateDragStep(launch, air, s.g, dt);
    if (problem) return { error: name + problem };
    const drag = dragPerMass(air);
    try {
      flights.push(simulate({
        speed: Math.abs(launch.v0), angleDeg: launch.angleDeg, g: s.g,
        startHeight: Math.max(launch.y0, 0), startX: launch.x0,
        dt: chooseDt(dt, drag, Math.abs(launch.v0), s.g), maxSteps: MAX_SAMPLES, drag,
      }));
    } catch (err) {
      // The engine's safety limit: too many time slices for this fluid.
      return { error: name + (err.message.includes("too long") ? THICK_FLUID_MESSAGE : err.message) };
    }
  }
  const ghostTimes = s.paths.map(({ launch }) =>
    exactFlightTime(Math.abs(launch.v0), launch.angleDeg, s.g, Math.max(launch.y0, 0)));
  return { flights, ghostTimes };
}
