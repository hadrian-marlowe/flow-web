// Tests for physics.js, the JavaScript copy of flow-project's projectile.py.
// Every Python test in tests/test_projectile.py is ported here by name, then
// the copy is checked against the numbers the Python engine saved.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { close, allClose } from "./helpers.js";
import {
  AREA_BASEBALL, Flight, areaFromDiameterCm, buoyancyRatio, chooseDt, diameterCmFromArea, dragConstant,
  dragForce, dragPerMass, exactFlightTime, exactPosition, exactVelocity, makeAir, simulate, step,
  terminalSpeed, weight,
} from "../projects/ball-with-air/physics.js";

const rad = (deg) => (deg * Math.PI) / 180;

test("stepChangesVelocityThenPosition", () => {
  const [x, y, vx, vy] = step(0, 0, 3, 4, 0.1, 10);
  close(vx, 3); close(vy, 3); close(x, 0.3); close(y, 0.3);
});

test("exactFormulasAtKnownPoint", () => {
  const [x, y] = exactPosition(1, 20, 45, 9.8);
  const [vx, vy] = exactVelocity(1, 20, 45, 9.8);
  close(x, 14.1421, { abs: 1e-3 }); close(y, 14.1421 - 4.9, { abs: 1e-3 });
  close(vx, 14.1421, { abs: 1e-3 }); close(vy, 14.1421 - 9.8, { abs: 1e-3 });
});

test("exactFlightTimeFlatGround", () => {
  close(exactFlightTime(20, 45, 9.8), (2 * 20 * Math.sin(rad(45))) / 9.8);
});

test("exactFlightTimeWithStartHeight", () => {
  close(exactFlightTime(0, 0, 9.8, 10), Math.sqrt(20 / 9.8));
});

test("simulateMatchesExactFormulas", () => {
  const flight = simulate({ speed: 20, angleDeg: 45, g: 9.8, startHeight: 0, dt: 0.001 });
  const tol = 0.01 * flight.range;
  for (const tCheck of [0.5, 1.0, 1.5, 2.0]) {
    const i = flight.indexAtTime(tCheck);
    const [ex, ey] = exactPosition(flight.t[i], 20, 45);
    const [evx, evy] = exactVelocity(flight.t[i], 20, 45);
    close(flight.x[i], ex, { abs: tol, rel: 0 }); close(flight.y[i], ey, { abs: tol, rel: 0 });
    close(flight.vx[i], evx, { abs: 1e-6, rel: 0 }); close(flight.vy[i], evy, { abs: 1e-6, rel: 0 });
  }
});

test("vxNeverChanges", () => {
  const flight = simulate({ speed: 20, angleDeg: 30 });
  allClose(flight.vx, flight.vx[0]);
});

test("rangeAndMaxHeightMatchFormulas", () => {
  const flight = simulate({ speed: 20, angleDeg: 45, g: 9.8 });
  close(flight.range, (20 ** 2 * Math.sin(rad(90))) / 9.8, { rel: 0.01 });
  close(flight.maxHeight, (20 * Math.sin(rad(45))) ** 2 / (2 * 9.8), { rel: 0.01 });
  close(flight.flightTime, exactFlightTime(20, 45), { rel: 0.01 });
});

test("simulateStopsAtGround", () => {
  const flight = simulate({ speed: 20, angleDeg: 45 });
  close(flight.y.at(-1), 0, { abs: 1e-9 });
  assert.ok(flight.y.every((y) => y >= -1e-9));
  const n = flight.t.length;
  assert.ok([flight.x, flight.y, flight.vx, flight.vy].every((a) => a.length === n));
});

test("simulateFromHeightLandsOnGround", () => {
  const flight = simulate({ speed: 10, angleDeg: 0, startHeight: 5 });
  close(flight.y[0], 5);
  close(flight.y.at(-1), 0, { abs: 1e-9 });
  close(flight.flightTime, exactFlightTime(10, 0, 9.8, 5), { rel: 0.01 });
});

test("higherGravityShorterRange", () => {
  assert.ok(simulate({ speed: 20, angleDeg: 45, g: 20 }).range < simulate({ speed: 20, angleDeg: 45, g: 9.8 }).range);
});

test("45DegreesGoesFarthestOnFlatGround", () => {
  const r45 = simulate({ speed: 20, angleDeg: 45 }).range;
  assert.ok(r45 > simulate({ speed: 20, angleDeg: 30 }).range);
  assert.ok(r45 > simulate({ speed: 20, angleDeg: 60 }).range);
});

test("straightUpHasZeroVx", () => {
  const flight = simulate({ speed: 20, angleDeg: 90 });
  allClose(flight.vx, 0);
  close(flight.range, 0, { abs: 1e-6 });
  assert.ok(flight.maxHeight > 0);
});

test("zeroLengthFlightIsSingleSample", () => {
  const flight = simulate({ speed: 20, angleDeg: 0, startHeight: 0 });
  assert.equal(flight.t.length, 1);
  assert.equal(flight.flightTime, 0);
});

test("badGravityRaises", () => {
  assert.throws(() => simulate({ speed: 20, angleDeg: 45, g: 0 }), /gravity must be a positive number \(like 9\.8\)/);
  assert.throws(() => exactFlightTime(20, 45, -9.8), /gravity/);
});

test("speedPropertyAndIndexAtTime", () => {
  const flight = simulate({ speed: 20, angleDeg: 45, dt: 0.001 });
  assert.ok(flight instanceof Flight);
  close(flight.speed(0), 20);
  assert.equal(flight.indexAtTime(-5), 0);
  assert.equal(flight.indexAtTime(1e9), flight.t.length - 1);
  close(flight.t[flight.indexAtTime(1.25)], 1.25, { abs: 0.0005 });
});

test("simulateStartXShiftsTheWholePath", () => {
  const base = simulate({ speed: 20, angleDeg: 45 });
  const shifted = simulate({ speed: 20, angleDeg: 45, startX: 5 });
  close(shifted.x[0], 5);
  close(shifted.x0, 5);
  close(shifted.range, base.range, { rel: 1e-6 });
  close(shifted.x.at(-1), base.x.at(-1) + 5, { rel: 1e-6 });
  const [ex] = exactPosition(1, 20, 45, 9.8, 0, 5);
  close(ex, 5 + 20 * Math.cos(rad(45)));
});

test("leftwardAndDownwardThrows", () => {
  const left = simulate({ speed: 20, angleDeg: 135 });
  assert.ok(left.x.at(-1) < 0 && left.range < 0);
  const down = simulate({ speed: 10, angleDeg: -30, startHeight: 10 });
  assert.ok(down.vy[0] < 0);
  close(down.y.at(-1), 0, { abs: 1e-9 });
  assert.ok(down.flightTime < exactFlightTime(0, 0, 9.8, 10));
});

test("simulateRefusesNonFiniteInputs", () => {
  assert.throws(() => simulate({ speed: NaN, angleDeg: 45 }), /every number must be an ordinary finite number/);
  assert.throws(() => simulate({ speed: 20, angleDeg: 45, g: Infinity }), /finite/);
});

test("simulateStopsRunawayFlights", () => {
  assert.throws(() => simulate({ speed: 1e6, angleDeg: 45, maxSteps: 10000 }), /flight too long to simulate/);
});

test("dragZeroIsOldPhysics", () => {
  const a = simulate({ speed: 20, angleDeg: 45 });
  const b = simulate({ speed: 20, angleDeg: 45, drag: 0 });
  assert.deepEqual(a.x, b.x);
  assert.deepEqual(a.y, b.y);
});

test("dropReachesTerminalSpeedAndFollowsTanh", () => {
  const k = 0.05, g = 9.8, vt = Math.sqrt(g / k);
  const f = simulate({ speed: 0, angleDeg: 0, g, startHeight: 2000, dt: 0.001, drag: k });
  for (const t of [0.5, 1.0, 2.0]) {
    const i = f.indexAtTime(t);
    close(f.vy[i], -vt * Math.tanh((g * f.t[i]) / vt), { rel: 5e-3 });
  }
  close(f.vy.at(-1), -vt, { rel: 5e-3 });
});

test("dragOnlySlowsThings", () => {
  const no = simulate({ speed: 20, angleDeg: 45 });
  const air = simulate({ speed: 20, angleDeg: 45, drag: 0.02 });
  const thick = simulate({ speed: 20, angleDeg: 45, drag: 0.08 });
  assert.ok(air.range < no.range && air.maxHeight < no.maxHeight);
  assert.ok(thick.range < air.range);
  const n = Math.min(no.t.length, air.t.length);
  for (let i = 1; i < n; i++) assert.ok(air.vx[i] < no.vx[i]);
  const rising = [];
  for (let i = 0; i < n; i++) if (air.vy[i] > 0 && no.vy[i] > 0) rising.push(i);
  for (const i of rising.slice(1)) assert.ok(air.speed(i) < no.speed(i));
});

test("horizontalThrowLosesVxEvenWithTinyGravity", () => {
  const f = simulate({ speed: 10, angleDeg: 0, g: 1e-6, startHeight: 1, drag: 0.1 });
  assert.ok(f.vx[1000] < 10);
});

test("airNumbers", () => {
  const air = makeAir({ on: true });
  close(air.area, 0.0043008, { rel: 1e-4 });
  close(diameterCmFromArea(air.area), 7.4);
  close(dragPerMass(air), (0.5 * 1.2 * 0.47 * air.area) / 0.145);
  assert.equal(dragPerMass(makeAir({ on: false })), 0);
  close(dragForce(air, 10), 0.5 * 1.2 * 0.47 * air.area * 100);
  close(diameterCmFromArea(areaFromDiameterCm(3.3)), 3.3, { abs: 1e-9 });
  assert.equal(terminalSpeed(makeAir({ on: true, rho: 0 }), 9.8), Infinity);
});

test("chooseDt", () => {
  assert.equal(chooseDt(0.001, 0, 20, 9.8), 0.001);
  assert.equal(chooseDt(0.001, dragPerMass(makeAir({ on: true })), 20, 9.8), 0.001);
  const k = dragPerMass(makeAir({ on: true, rho: 1000 }));
  close(chooseDt(0.001, k, 20, 9.8), 0.05 / (k * 20));
  close(chooseDt(0.001, k, 0, 9.8), Math.min(0.001, 0.05 / (k * Math.sqrt(9.8 / k))));
});

test("anyEnvironmentSettles", () => {
  const k = dragPerMass(makeAir({ on: true, rho: 1000 }));
  const dt = chooseDt(0.001, k, 20, 9.8);
  const a = simulate({ speed: 20, angleDeg: 45, startHeight: 3, dt, drag: k });
  const b = simulate({ speed: 20, angleDeg: 45, startHeight: 3, dt: dt / 2, drag: k });
  close(a.range, b.range, { rel: 0.01 });
  close(a.vy.at(-1), -Math.sqrt(9.8 / k), { rel: 0.01 });
});

test("dropWithAirFromRestHasNoDivisionByZero", () => {
  const f = simulate({ speed: 0, angleDeg: 0, startHeight: 5, drag: 0.5 });
  assert.ok(f.vy.every(Number.isFinite));
  assert.ok(f.flightTime > simulate({ speed: 0, angleDeg: 0, startHeight: 5 }).flightTime);
});

test("airDragConstantAndWeight", () => {
  const air = makeAir({ on: true });
  close(dragConstant(air), 0.5 * 1.2 * 0.47 * air.area);
  close(weight(air, 9.8), 0.145 * 9.8);
});

// --- new in the web version ----------------------------------------------------

test("buoyancy ratio", () => {
  const ball = (mass, d, rho = 1.2) => makeAir({ on: true, mass, area: areaFromDiameterCm(d), rho });
  close(buoyancyRatio(ball(0.0027, 4.0)), 0.0149, { rel: 1e-2 });
  close(buoyancyRatio(ball(0.145, 7.4)), 0.00176, { rel: 1e-2 });
  close(buoyancyRatio(ball(0.27, 21)), 0.0216, { rel: 1e-2 });
  close(buoyancyRatio(ball(7.26, 12)), 0.000150, { rel: 1e-2 });
  close(buoyancyRatio(ball(7.26, 21.8)), 0.000897, { rel: 1e-2 });
  close(buoyancyRatio(ball(0.27, 21, 2.8)), 0.050, { rel: 1e-2 });
  assert.equal(AREA_BASEBALL, areaFromDiameterCm(7.4));
});

// --- the JavaScript must match the Python engine's saved answers ---------------

const reference = JSON.parse(readFileSync(new URL("./python-reference.json", import.meta.url)));

for (const c of reference) {
  test(`matches python reference: ${c.name}`, () => {
    const i = c.inputs;
    const air = makeAir({ on: i.air_on, rho: i.rho, area: areaFromDiameterCm(i.diameter_cm), cd: i.cd, mass: i.mass });
    const drag = dragPerMass(air);
    const dt = chooseDt(0.001, drag, Math.abs(i.speed), i.g);
    const f = simulate({ speed: i.speed, angleDeg: i.angle_deg, g: i.g, startHeight: i.start_height, startX: i.start_x, dt, drag });
    const near = (a, b, what) => close(a, b, { abs: 1e-9, rel: 0 }, `${c.name} ${what}:`);
    near(drag, c.drag, "drag");
    near(dt, c.dt, "dt");
    assert.equal(f.t.length, c.n_samples, `${c.name} number of samples`);
    near(f.flightTime, c.flight_time, "flight time");
    near(f.range, c.range, "range");
    near(f.maxHeight, c.max_height, "max height");
    near(exactFlightTime(i.speed, i.angle_deg, i.g, i.start_height), c.exact_flight_time, "exact flight time");
    for (const [k, t, x, y, vx, vy] of c.samples) {
      near(f.t[k], t, `t[${k}]`); near(f.x[k], x, `x[${k}]`); near(f.y[k], y, `y[${k}]`);
      near(f.vx[k], vx, `vx[${k}]`); near(f.vy[k], vy, `vy[${k}]`);
    }
  });
}

test("indexAtTime finds the nearest sample like Python's argmin", () => {
  const f = new Flight([0, 0.1, 0.2, 0.3], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]);
  const slow = (t) => f.t.reduce((best, v, i) => (Math.abs(v - t) < Math.abs(f.t[best] - t) ? i : best), 0);
  for (const t of [-1, 0, 0.04, 0.05, 0.06, 0.149, 0.15, 0.151, 0.29, 0.3, 5]) assert.equal(f.indexAtTime(t), slow(t), `t=${t}`);
  const big = simulate({ speed: 20, angleDeg: 45 });
  for (const t of [0.0005, 1.2345, 2.88]) {
    const want = big.t.reduce((best, v, i) => (Math.abs(v - t) < Math.abs(big.t[best] - t) ? i : best), 0);
    assert.equal(big.indexAtTime(t), want);
  }
});
