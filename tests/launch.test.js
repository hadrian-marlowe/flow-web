// Tests for launch.js, the JavaScript copy of flow-project's launch.py.
// Every Python test in tests/test_launch.py is ported here by name.
import { test } from "node:test";
import assert from "node:assert/strict";
import { close } from "./helpers.js";
import { makeAir } from "../projects/ball-with-air/physics.js";
import {
  MAX_SAMPLES, THICK_FLUID_MESSAGE, fromComponents, launchValues, launchVx, launchVy, makeLaunch, parseNumber,
  validateAir, validateDragStep, validateFlightSize, validateLaunch, validateWorld,
} from "../projects/ball-with-air/launch.js";

const deg = (rad) => rad * (180 / Math.PI);

test("componentsFromPolar", () => {
  const l = makeLaunch({ v0: 20, angleDeg: 45 });
  close(launchVx(l), 14.1421, { abs: 1e-3 });
  close(launchVy(l), 14.1421, { abs: 1e-3 });
});

test("setComponentsUpdatesPolar", () => {
  const l = fromComponents(makeLaunch({ v0: 20, angleDeg: 45 }), 20, 14.142135);
  close(l.v0, Math.hypot(20, 14.142135));
  close(l.angleDeg, deg(Math.atan2(14.142135, 20)));
  close(launchVx(l), 20);
  close(launchVy(l), 14.142135);
});

test("roundTripIsStable", () => {
  const start = makeLaunch({ v0: 17.3, angleDeg: 28 });
  const l = fromComponents(start, launchVx(start), launchVy(start));
  close(l.v0, 17.3, { abs: 1e-9 });
  close(l.angleDeg, 28, { abs: 1e-9 });
});

test("setPolar", () => {
  const l = makeLaunch({ v0: 10, angleDeg: 90 });
  close(launchVx(l), 0, { abs: 1e-9 });
  close(launchVy(l), 10);
});

test("negativeComponentsGiveAnglesOutside0To90", () => {
  close(fromComponents(makeLaunch(), -10, 10).angleDeg, 135);
  assert.ok(fromComponents(makeLaunch(), 10, -5).angleDeg < 0);
});

test("fromComponents keeps the start position and makes a new object", () => {
  const start = makeLaunch({ x0: 2, y0: 3 });
  const l = fromComponents(start, 1, 1);
  assert.equal(l.x0, 2);
  assert.equal(l.y0, 3);
  assert.equal(start.v0, 20);
});

test("asDictKeys", () => {
  assert.deepEqual(Object.keys(launchValues(makeLaunch())).sort(), ["angleDeg", "v0", "vx", "vy", "x0", "y0"]);
});

for (const [text, expected] of [["1.25", 1.25], [" 2 ", 2], ["-3", -3], ["", null], ["abc", null], ["1,25", null]]) {
  test(`parseNumber(${JSON.stringify(text)})`, () => assert.equal(parseNumber(text), expected));
}

test("parseNumber rejects what Python's float() rejects", () => {
  for (const text of ["   ", "0x10", "Infinity", "1 2", "--1", "1e"]) assert.equal(parseNumber(text), null, text);
  for (const [text, value] of [["+4", 4], [".5", 0.5], ["5.", 5], ["1e3", 1000], ["2.5E-1", 0.25]]) {
    assert.equal(parseNumber(text), value, text);
  }
});

test("validateMessages", () => {
  assert.equal(validateLaunch(makeLaunch()), null);
  assert.equal(validateLaunch(makeLaunch({ y0: -3 })), "start height can't be below the ground");
  assert.equal(validateLaunch(makeLaunch({ v0: -1 })), "speed can't be negative");
  assert.equal(validateWorld(9.8, 0, 45, 0, 15), null);
  assert.equal(validateWorld(0, 0, 45, 0, 15), "gravity must be a positive number");
  assert.equal(validateWorld(9.8, 45, 45, 0, 15), "x max must be bigger than x min");
  assert.equal(validateWorld(9.8, 0, 45, 20, 15), "y max must be bigger than y min");
});

for (const text of ["nan", "inf", "-inf", "1e400"]) {
  test(`parseNumberRejectsNonFinite(${text})`, () => assert.equal(parseNumber(text), null));
}

test("flightTooLongToSimulateIsRefused", () => {
  assert.equal(validateFlightSize(makeLaunch({ v0: 20 }), 9.8, 0.001), null);
  const msg = validateFlightSize(makeLaunch({ v0: 1e6 }), 9.8, 0.001);
  assert.ok(msg !== null && msg.includes("too long"));
  assert.notEqual(validateFlightSize(makeLaunch({ v0: 20 }), 0.0001, 0.001), null);
  assert.equal(MAX_SAMPLES, 2_000_000);
});

test("flight-size message matches Python's wording", () => {
  assert.equal(
    validateFlightSize(makeLaunch({ v0: 20000 }), 9.8, 0.001),
    "that flight would last 2886 s, too long to simulate. Try a smaller speed or bigger gravity",
  );
});

test("startingAirIsFine", () => assert.equal(validateAir(makeAir()), null));
test("negativeDensityIsRefused", () => assert.ok(validateAir(makeAir({ rho: -1 })).includes("density")));
test("negativeAreaIsRefused", () => assert.ok(validateAir(makeAir({ area: -0.01 })).includes("area")));
test("negativeDragCoefficientIsRefused", () => assert.ok(validateAir(makeAir({ cd: -0.1 })).includes("drag coefficient")));
for (const mass of [0, -1]) {
  test(`massMustBePositive(${mass})`, () => assert.ok(validateAir(makeAir({ mass })).includes("mass")));
}
test("airCheckedEvenWhenOff", () => assert.notEqual(validateAir(makeAir({ on: false, mass: 0 })), null));
test("anyEnvironmentIsAllowed", () => assert.equal(validateAir(makeAir({ rho: 1e6 })), null));

test("thinAirNeedsNoExtraSlices", () => {
  assert.equal(validateDragStep(makeLaunch(), makeAir({ on: true }), 9.8, 0.001), null);
  assert.equal(validateDragStep(makeLaunch(), makeAir({ on: false, rho: 1e9 }), 9.8, 0.001), null);
});

test("hopelesslyThickFluidIsRefusedBeforeSimulating", () => {
  const drop = makeLaunch({ v0: 0, angleDeg: 0, y0: 10 });
  const message = validateDragStep(drop, makeAir({ on: true, rho: 1e7 }), 9.8, 0.001);
  assert.ok(message.includes("too many time slices"));
  assert.equal(message, THICK_FLUID_MESSAGE);
});

test("thickButPossibleFluidIsAllowed", () => {
  const drop = makeLaunch({ v0: 0, angleDeg: 0, y0: 10 });
  assert.equal(validateDragStep(drop, makeAir({ on: true, rho: 1e6 }), 9.8, 0.001), null);
});
