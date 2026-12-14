// Physics engine for a ball flying under gravity, with or without air.
//
// This is the JavaScript copy of flow-project's `src/flow_project/projectile.py`.
// It does the same maths in the same order, so it gets the same numbers: the
// tests check it against answers saved from the Python version.
//
// This is a *time-stepping* simulation. Instead of plugging numbers into the
// parabola formulas, we move the ball forward in tiny slices of time. In each
// slice the forces (gravity, and air drag if it is on) nudge the velocity, then
// the velocity nudges the position.
//
// Air resistance is one number in the loop, `drag` = ½·ρ·C_d·A / m. With
// drag = 0 this is the no-air ball, exactly.
//
// Every line that does physics is marked with a `// PHYSICS:` comment.

// ---------------------------------------------------------------------------
// SETTINGS — the starting ball and air (a baseball in sea-level air)
// ---------------------------------------------------------------------------
export const DEFAULT_RHO = 1.2; // kg/m³, density of sea-level air
export const DEFAULT_CD = 0.47; // drag coefficient of a smooth ball (no units)
export const DEFAULT_MASS = 0.145; // kg, a baseball
export const DEFAULT_DIAMETER_CM = 7.4; // cm, a baseball
// ---------------------------------------------------------------------------

// Python's math.radians / math.degrees multiply by these exact numbers, so we
// do too (writing deg * Math.PI / 180 would round slightly differently).
const DEG_TO_RAD = Math.PI / 180;

/** The stored result of one simulated flight. Index i of every array is one moment. */
export class Flight {
  constructor(t, x, y, vx, vy, drag = 0, dt = 0) {
    this.t = t; // time, s
    this.x = x; // sideways position, m
    this.y = y; // height, m
    this.vx = vx; // sideways velocity, m/s
    this.vy = vy; // up/down velocity, m/s (negative = falling)
    this.drag = drag; // the drag number ½·ρ·C_d·A / m this flight used (0 = no air)
    this.dt = dt; // the time slice this flight used, s
  }

  /** Total speed at moment i (length of the velocity arrow). */
  speed(i) {
    return Math.hypot(this.vx[i], this.vy[i]); // PHYSICS: speed = √(vx² + vy²)
  }

  /** Time when the ball lands, s. */
  get flightTime() {
    return this.t[this.t.length - 1];
  }

  /** Highest point reached, m. */
  get maxHeight() {
    let best = -Infinity;
    for (const y of this.y) if (y > best) best = y;
    return best;
  }

  /** Where the ball started sideways, m. */
  get x0() {
    return this.x[0];
  }

  /** How far sideways the ball travelled before landing, m (negative for a throw to the left). */
  get range() {
    return this.x[this.x.length - 1] - this.x[0];
  }

  /** Index of the stored sample closest to time t (clamped to the ends). */
  indexAtTime(t) {
    // The times only go up, so halve the search each step (fast even for a
    // million samples), then pick the nearer of the two neighbours.
    const times = this.t;
    let lo = 0;
    let hi = times.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (times[mid] < t) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0 && Math.abs(times[lo - 1] - t) <= Math.abs(times[lo] - t)) return lo - 1;
    return lo;
  }
}

/**
 * Move the ball forward by one tiny slice of time `dt`.
 *
 * Gravity pulls down. Air drag (when drag > 0) pushes straight against the
 * motion, harder the faster the ball goes. We update the velocity first and
 * then use the *new* velocity to move the position ("semi-implicit Euler").
 */
export function step(x, y, vx, vy, dt, g, drag = 0) {
  const speed = Math.sqrt(vx * vx + vy * vy); // PHYSICS: speed = √(vx² + vy²)
  const ax = -drag * speed * vx; // PHYSICS: drag pushes back against the sideways motion
  const ay = -g - drag * speed * vy; // PHYSICS: gravity pulls down, drag pushes against up/down motion
  const vxNew = vx + ax * dt; // PHYSICS: acceleration changes the sideways velocity
  const vyNew = vy + ay * dt; // PHYSICS: acceleration changes the up/down velocity
  const xNew = x + vxNew * dt; // PHYSICS: sideways position moves by the (new) sideways velocity
  const yNew = y + vyNew * dt; // PHYSICS: height moves by the (new) vertical velocity
  return [xNew, yNew, vxNew, vyNew];
}

function checkGravity(g) {
  if (!(g > 0)) throw new Error("gravity must be a positive number (like 9.8)");
}

/** Split a launch speed and angle into sideways and upward parts. */
function launchVelocity(speed, angleDeg) {
  const angle = angleDeg * DEG_TO_RAD;
  const vx = speed * Math.cos(angle); // PHYSICS: sideways part of the launch velocity
  const vy = speed * Math.sin(angle); // PHYSICS: upward part of the launch velocity
  return [vx, vy];
}

/**
 * Run the whole flight in tiny time slices and return the stored samples.
 *
 * The loop runs until the ball comes back down to the ground (y = 0). The last
 * sample is clipped so it sits exactly on the ground. A flight that would need
 * more than `maxSteps` slices is refused instead of filling up memory.
 */
export function simulate({
  speed, angleDeg, g = 9.8, startHeight = 0, dt = 0.001, startX = 0, maxSteps = 5_000_000, drag = 0,
}) {
  if (![speed, angleDeg, g, startHeight, dt, startX, drag].every(Number.isFinite)) {
    throw new Error("every number must be an ordinary finite number");
  }
  checkGravity(g);
  if (drag < 0) throw new Error("drag can't be negative");
  let [vx, vy] = launchVelocity(speed, angleDeg);
  let t = 0;
  let x = startX;
  let y = startHeight;
  const ts = [t], xs = [x], ys = [y], vxs = [vx], vys = [vy];

  // Already on the ground and not going up: there is no flight at all.
  if (y <= 0 && vy <= 0) return new Flight(ts, xs, ys, vxs, vys, drag, dt);

  for (;;) {
    if (ts.length > maxSteps) throw new Error("flight too long to simulate");
    const [xNew, yNew, vxNew, vyNew] = step(x, y, vx, vy, dt, g, drag); // PHYSICS: one time slice
    const tNew = t + dt;
    if (yNew < 0) {
      // The ball crossed below the ground during this slice. Find the fraction
      // of the slice where it hit y = 0 and clip to that point.
      const fraction = y / (y - yNew); // 0 = start of slice, 1 = end of slice
      ts.push(t + fraction * dt);
      xs.push(x + fraction * (xNew - x));
      ys.push(0);
      vxs.push(vxNew);
      vys.push(vy + fraction * (vyNew - vy));
      break;
    }
    t = tNew; x = xNew; y = yNew; vx = vxNew; vy = vyNew;
    ts.push(t); xs.push(x); ys.push(y); vxs.push(vx); vys.push(vy);
  }
  return new Flight(ts, xs, ys, vxs, vys, drag, dt);
}

/** Textbook position at time t (no air). */
export function exactPosition(t, speed, angleDeg, g = 9.8, startHeight = 0, startX = 0) {
  const [vx, vy] = launchVelocity(speed, angleDeg);
  const x = startX + vx * t; // PHYSICS: x = x0 + vx · t
  const y = startHeight + vy * t - 0.5 * g * t * t; // PHYSICS: y = h + vy·t − ½·g·t²
  return [x, y];
}

/** Textbook velocity at time t (no air). */
export function exactVelocity(t, speed, angleDeg, g = 9.8) {
  const [vx, vy] = launchVelocity(speed, angleDeg);
  return [vx, vy - g * t]; // PHYSICS: vx stays the same; vy = vy0 − g·t
}

/** Textbook time until the ball lands (solves y = 0 for t). */
export function exactFlightTime(speed, angleDeg, g = 9.8, startHeight = 0) {
  checkGravity(g);
  const [, vy] = launchVelocity(speed, angleDeg);
  // PHYSICS: 0 = h + vy·t − ½·g·t²  →  t = (vy + √(vy² + 2·g·h)) / g
  return (vy + Math.sqrt(vy * vy + 2 * g * startHeight)) / g;
}

// ---------------------------------------------------------------------------
// Air resistance settings
// ---------------------------------------------------------------------------

/** Cross-section area (m²) of a ball whose diameter is dCm centimetres. */
export function areaFromDiameterCm(dCm) {
  const radiusM = dCm / 100 / 2; // PHYSICS: cm → m, then half the diameter is the radius
  return Math.PI * radiusM * radiusM; // PHYSICS: area of a circle = π·r²
}

/** Diameter (cm) of a ball whose cross-section area is `area` m². */
export function diameterCmFromArea(area) {
  return 2 * Math.sqrt(area / Math.PI) * 100; // PHYSICS: d = 2·√(A/π), then m → cm
}

export const AREA_BASEBALL = areaFromDiameterCm(DEFAULT_DIAMETER_CM); // m²

/**
 * One path's air settings: the fluid and the ball, as a plain object.
 *   rho  = fluid density, kg/m³    area = the ball's cross-section area, m²
 *   cd   = drag coefficient         mass = the ball's mass, kg
 *   on   = false means no air at all for this path
 */
export function makeAir(overrides = {}) {
  return { on: false, rho: DEFAULT_RHO, area: AREA_BASEBALL, cd: DEFAULT_CD, mass: DEFAULT_MASS, ...overrides };
}

/** ½·ρ·C_d·A: multiply by v² to get the drag force in newtons. */
export function dragConstant(air) {
  return 0.5 * air.rho * air.cd * air.area; // PHYSICS: the part of ½ρC_dA·v² that isn't speed
}

/** The ball's weight (gravity's pull on it), in newtons. */
export function weight(air, g) {
  return air.mass * g; // PHYSICS: weight = m·g
}

/** The drag number the engine needs: ½·ρ·C_d·A / m (0 when air is off). */
export function dragPerMass(air) {
  if (!air.on) return 0;
  return dragConstant(air) / air.mass; // PHYSICS: drag = ½ρC_dA / m
}

/** The fastest the ball can fall in this fluid, m/s (Infinity with no drag). */
export function terminalSpeed(air, g) {
  const drag = dragPerMass(air);
  if (drag === 0) return Infinity;
  return Math.sqrt(g / drag); // PHYSICS: falling stops speeding up when drag·v² = g
}

/** Size of the air's push on the ball at this speed, in newtons. */
export function dragForce(air, speed) {
  if (!air.on) return 0;
  return dragConstant(air) * speed * speed; // PHYSICS: F = ½·ρ·C_d·A·v²
}

/**
 * Pick a time slice small enough for this fluid. In one slice, drag may change
 * the velocity by at most 5%. Thin air keeps `dt`; thick fluids get finer slices.
 */
export function chooseDt(dt, drag, v0, g) {
  if (drag <= 0) return dt;
  const terminal = Math.sqrt(g / drag); // PHYSICS: terminal speed v_t = √(g / drag)
  const fastest = Math.max(Math.abs(v0), terminal);
  return Math.min(dt, 0.05 / (drag * fastest)); // PHYSICS: drag·v·dt ≤ 5% of the velocity
}

/**
 * How big buoyancy is compared with the ball's weight (0.05 = 5%).
 *
 * New in the web version (the simulation itself leaves buoyancy out; this
 * number is only used to warn when leaving it out makes the results wrong).
 * buoyancy ÷ weight = (ρ_fluid·V·g) ÷ (ρ_ball·V·g) = ρ_fluid ÷ ρ_ball.
 */
export function buoyancyRatio(air) {
  const radius = Math.sqrt(air.area / Math.PI); // PHYSICS: r from the cross-section area A = π·r²
  const volume = (4 / 3) * Math.PI * radius ** 3; // PHYSICS: volume of a sphere = 4/3·π·r³
  const ballDensity = air.mass / volume; // PHYSICS: ball density = m / V
  return air.rho / ballDensity; // PHYSICS: buoyancy ÷ weight = fluid density ÷ ball density
}
