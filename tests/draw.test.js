// Tests for the parts of draw.js that are plain maths (no canvas needed).
import { test } from "node:test";
import assert from "node:assert/strict";
import { close } from "./helpers.js";
import { niceTicks, toPixel } from "../projects/ball-with-air/draw.js";

test("toPixel maps metres to pixels with y pointing up", () => {
  const px = toPixel([0, 10, 0, 5], 200, 100);
  assert.deepEqual(px(0, 0), [0, 100]);
  assert.deepEqual(px(10, 5), [200, 0]);
  assert.deepEqual(px(5, 2.5), [100, 50]);
});

test("toPixel handles a minimum below zero", () => {
  const px = toPixel([-10, 10, -1, 1], 400, 200);
  assert.deepEqual(px(0, 0), [200, 100]);
});

test("niceTicks gives round numbers inside the range", () => {
  assert.deepEqual(niceTicks(0, 45, 5), [0, 10, 20, 30, 40]);
  assert.deepEqual(niceTicks(-0.25, 12.7, 5), [0, 2, 4, 6, 8, 10, 12]);
  const small = niceTicks(-0.5, 0.5, 4);
  assert.ok(small.includes(0) && small.every((t) => t >= -0.5 && t <= 0.5));
  close(niceTicks(0, 1, 5)[1], 0.2);
});
