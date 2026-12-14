// Tests for playback.js, the JavaScript copy of flow-project's player.py.
// Every Python test in tests/test_player.py is ported here by name.
import { test } from "node:test";
import assert from "node:assert/strict";
import { close } from "./helpers.js";
import { Flight, simulate } from "../projects/ball-with-air/physics.js";
import { MAX_FRAME_S, Playback, frameAdvance, nextPauseTime } from "../projects/ball-with-air/playback.js";

const two = () => [simulate({ speed: 20, angleDeg: 45 }), simulate({ speed: 20, angleDeg: 30, startHeight: 5 })];
const closeList = (a, b) => { assert.equal(a.length, b.length); a.forEach((v, i) => close(v, b[i])); };

test("nextPauseTime", () => {
  close(nextPauseTime(0, 0.5), 0.5);
  close(nextPauseTime(0.49, 0.5), 0.5);
  close(nextPauseTime(0.5, 0.5), 1.0);
  assert.throws(() => nextPauseTime(0, 0), /pause interval must be a positive number of seconds/);
});

test("startsAtZeroPlaying", () => {
  const f = two();
  const p = new Playback(f);
  assert.ok(p.t === 0 && !p.paused && !p.finished);
  close(p.endTime, Math.max(...f.map((x) => x.flightTime)));
  close(p.state(0).speed, 20);
});

test("advanceMovesFrameDt", () => {
  const p = new Playback(two(), { frameDt: 0.02 });
  p.advance(); p.advance();
  close(p.t, 0.04);
  close(p.state(0).t, 0.04, { abs: 0.0005 });
});

test("noAutoPauseByDefaultRunsToEnd", () => {
  const p = new Playback(two(), { frameDt: 0.02 });
  for (let k = 0; k < 10000; k++) p.advance();
  assert.ok(p.finished && p.paused);
  close(p.t, p.endTime);
});

test("autoPauseExactMultiples", () => {
  const p = new Playback(two(), { frameDt: 0.02, pauseInterval: 0.25, autoPause: true });
  const stops = [];
  for (let k = 0; k < 10000; k++) {
    if (p.paused) {
      stops.push(p.t);
      if (p.finished) break;
      p.togglePause();
    }
    p.advance();
  }
  closeList(stops.slice(0, 4), [0.25, 0.5, 0.75, 1.0]);
  for (let k = 1; k < stops.length; k++) assert.ok(stops[k] > stops[k - 1]);
});

test("pauseMarksEachVisiblePath", () => {
  const p = new Playback(two());
  for (let k = 0; k < 10; k++) p.advance();
  p.togglePause();
  assert.deepEqual(p.marks.map((m) => m[0]), [0, 1]);
  close(p.marks[0][3], p.t);
  p.togglePause();
  assert.ok(!p.paused && p.marks.length === 2);
});

test("hiddenPathGetsNoMark", () => {
  const f = two();
  const p = new Playback(f, { visible: [true, false] });
  p.jumpTo(1.0);
  assert.deepEqual(p.marks.map((m) => m[0]), [0]);
  close(p.endTime, f[0].flightTime);
});

test("landedPathStaysAtLanding", () => {
  const f = two();
  const i = f[0].flightTime < f[1].flightTime ? 0 : 1;
  const short = f[i];
  const p = new Playback(f);
  p.jumpTo(short.flightTime + 0.3);
  const s = p.state(i);
  assert.ok(s.landed);
  close(s.y, 0, { abs: 1e-9 });
  close(s.x, short.x.at(-1));
  close(s.t, short.flightTime);
  assert.deepEqual(p.marks.map((m) => m[0]), [1 - i]);
});

test("stepJumpScrub", () => {
  const p = new Playback(two(), { pauseInterval: 0.5 });
  p.stepForward();
  assert.ok(p.paused); close(p.t, 0.5);
  p.jumpTo(1.23);
  close(p.t, 1.23); close(p.marks.at(-1)[3], 1.23);
  const n = p.marks.length;
  p.scrubTo(2.0);
  close(p.t, 2.0); assert.ok(p.paused && p.marks.length === n);
  p.jumpTo(99);
  assert.ok(p.finished);
  p.jumpTo(-1);
  assert.equal(p.t, 0);
});

test("noDuplicateMarksSameTime", () => {
  const p = new Playback(two());
  p.jumpTo(1.0); p.togglePause(); p.togglePause();
  assert.equal(p.marks.length, 2);
});

test("resumeAfterEndRestartsAndClearMarks", () => {
  const p = new Playback(two());
  p.jumpTo(99); p.togglePause();
  assert.ok(p.t === 0 && !p.paused);
  p.jumpTo(0.5); p.clearMarks();
  assert.deepEqual(p.marks, []);
});

test("coarseDtReachesEnd", () => {
  const p = new Playback([simulate({ speed: 20, angleDeg: 45, dt: 0.05 })], { frameDt: 0.02, pauseInterval: 0.25, autoPause: true });
  for (let k = 0; k < 10000; k++) {
    if (p.paused && !p.finished) p.togglePause();
    p.advance();
  }
  assert.ok(p.finished);
});

test("setFlightsRestarts", () => {
  const p = new Playback(two());
  p.jumpTo(1.0);
  p.setFlights([simulate({ speed: 10, angleDeg: 60 })]);
  assert.ok(p.t === 0 && !p.paused && p.visible.length === 1);
});

test("zeroLengthFlightIsFinished", () => {
  const p = new Playback([simulate({ speed: 20, angleDeg: 0 })]);
  assert.ok(p.finished && p.state(0).landed);
});

test("setAutoPauseTurnsItOnMidFlight", () => {
  const p = new Playback(two(), { frameDt: 0.02, autoPause: false });
  for (let k = 0; k < 10; k++) p.advance();
  p.setAutoPause(true, 0.25);
  while (!p.paused) p.advance();
  close(p.t, 0.25);
  p.setAutoPause(false);
  p.togglePause();
  for (let k = 0; k < 10000; k++) p.advance();
  assert.ok(p.finished);
});

test("advanceByAChosenAmount", () => {
  const p = new Playback(two(), { frameDt: 0.02 });
  p.advance(0.05);
  close(p.t, 0.05);
});

test("setVisibleAppliesAtOnceAndClamps", () => {
  const f = two();
  const p = new Playback(f);
  const longer = f[0].flightTime > f[1].flightTime ? 0 : 1;
  p.jumpTo(p.endTime);
  p.setVisible(longer, false);
  assert.equal(p.visible[longer], false);
  close(p.t, p.endTime);
});

// --- no-air ghosts ------------------------------------------------------------

function flightLasting(seconds) {
  const t = [0, seconds / 2, seconds];
  return new Flight(t, [...t], [0, 1, 0], [1, 1, 1], [1, 0, -1]);
}

test("endTimeWaitsForTheGhost", () => {
  const p = new Playback([flightLasting(2)], { ghostTimes: [2.9] });
  close(p.endTime, 2.9);
  p.advance(5);
  close(p.t, 2.9);
  assert.ok(p.state(0).landed);
});

test("ballLandingAfterItsGhostSetsTheEnd", () => {
  const p = new Playback([flightLasting(4)], { ghostTimes: [3] });
  close(p.endTime, 4);
  close(p.ghostTime(0), 3);
});

test("hiddenPathGhostDoesNotStretchEnd", () => {
  const p = new Playback([flightLasting(2), flightLasting(2)], { visible: [true, false], ghostTimes: [2, 9] });
  close(p.endTime, 2);
});

test("noGhostTimesMeansOldBehaviour", () => {
  const f = two();
  const p = new Playback(f);
  close(p.endTime, Math.max(...f.map((x) => x.flightTime)));
  close(p.ghostTime(1), f[1].flightTime);
});

test("setFlightsTakesNewGhostTimes", () => {
  const p = new Playback([flightLasting(2)]);
  p.setFlights([flightLasting(1)], undefined, [3.5]);
  close(p.endTime, 3.5);
});

// --- new in the web version ---------------------------------------------------

test("frameAdvance clamps long gaps", () => {
  assert.equal(MAX_FRAME_S, 0.1);
  close(frameAdvance(5, 0.5), 0.05);
  close(frameAdvance(0.016, 0.5), 0.008);
  assert.equal(frameAdvance(-1, 1), 0);
});

test("no-flight path", () => {
  const p = new Playback([simulate({ speed: 20, angleDeg: 0 })]);
  assert.equal(p.endTime, 0);
  assert.equal(p.finished, true);
  assert.equal(p.state(0).landed, true);
  assert.doesNotThrow(() => p.advance());
});
