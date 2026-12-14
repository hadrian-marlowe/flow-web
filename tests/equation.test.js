// Tests for equation.js: the path equation with the selected path's numbers in it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { AREA_BASEBALL } from "../projects/ball-with-air/physics.js";
import { makeSettings, withPathValue } from "../projects/ball-with-air/settings.js";
import { dragPieces, equationPieces, fmt } from "../projects/ball-with-air/equation.js";

const numbers = (pieces) => pieces.filter((p) => p.kind === "number");

test("equation shows the path's numbers", () => {
  const pieces = equationPieces(makeSettings(), 0);
  assert.deepEqual(numbers(pieces).map((p) => p.text), ["0", "20", "45°", "0", "20", "45°", "9.8"]);
  assert.deepEqual(numbers(pieces).map((p) => p.key), ["x0", "v0", "angleDeg", "y0", "v0", "angleDeg", "g"]);
  assert.deepEqual(pieces[0], { kind: "vector", text: "r" }, "r is a vector: drawn with an arrow on top");
  assert.equal(pieces.map((p) => p.text).join(""),
    "r(t) = (0 + (20 cos 45°) t) î + (0 + (20 sin 45°) t − ½ 9.8 t²) ĵ");
});

test("equation rounds like the Python banner", () => {
  const s = withPathValue(makeSettings(), 1, "vx", "10").settings; // angle becomes atan(14.142 / 10) = 54.7356...°
  const texts = numbers(equationPieces(s, 1)).map((p) => p.text);
  assert.equal(texts[2], "54.74°");
});

test("drag line only with air", () => {
  const s = makeSettings();
  assert.deepEqual(dragPieces(s, 0), []);
  const pieces = dragPieces(s, 1);
  const worked = pieces.filter((p) => p.kind === "worked");
  assert.equal(worked.length, 1);
  assert.equal(worked[0].text, (0.5 * 1.2 * 0.47 * AREA_BASEBALL).toPrecision(3));
  assert.deepEqual(numbers(pieces).map((p) => [p.key, p.text]), [["rho", "1.2"], ["cd", "0.47"], ["area", "0.004301"]]);
  assert.equal(pieces.map((p) => p.text).join(""), "F_drag = ½ · 1.2 · 0.47 · 0.004301 · v² = 0.00121 · v² N");
});

test("fmt is Python's _fmt", () => {
  assert.equal(fmt(20), "20");
  assert.equal(fmt(14.1421356), "14.142");
  assert.equal(fmt(0.0004), "0");
  assert.equal(fmt(-3), "-3");
});
