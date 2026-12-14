// Small test helpers shared by the test files (not part of the site).
import assert from "node:assert/strict";

// Like Python's pytest.approx: passes if a and b are within abs OR rel of each other.
export function close(actual, expected, { abs = 1e-12, rel = 1e-6 } = {}, message = "") {
  if (expected === Infinity || expected === -Infinity) {
    assert.equal(actual, expected, message);
    return;
  }
  const tolerance = Math.max(abs, rel * Math.abs(expected));
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${message} expected ${expected}, got ${actual} (allowed ±${tolerance})`,
  );
}

// Like numpy's allclose against one value.
export function allClose(values, target, atol = 1e-8) {
  for (const v of values) assert.ok(Math.abs(v - target) <= atol + 1e-5 * Math.abs(target), `${v} is not close to ${target}`);
}
