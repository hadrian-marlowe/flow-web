// Playback: one shared clock for one or two stored flights.
//
// This is the JavaScript copy of flow-project's `src/flow_project/player.py`.
// There is no drawing code in here. It only answers questions like "what time
// is it?", "are we paused?" and "where is each ball right now?".
//
// The clock `t` is a smooth number of seconds. Each ball shows the stored
// physics sample closest to that time. When a ball has landed it stays on the
// ground while the clock keeps running for the other ball.

// ---------------------------------------------------------------------------
// SETTINGS
// ---------------------------------------------------------------------------
// Longest stretch of real time one animation frame may cover, in seconds. When
// you switch back to this tab after a while (or a slow phone skips frames),
// the ball carries on from where it was instead of jumping ahead.
export const MAX_FRAME_S = 0.1;
// ---------------------------------------------------------------------------

// Tiny tolerance so 0.5 counts as "already at 0.5" and not "just before 0.5"
const EPS = 1e-9;

/** The next multiple of `interval` strictly after `t`. (0, 0.5) → 0.5; (0.5, 0.5) → 1.0. */
export function nextPauseTime(t, interval) {
  if (!(interval > 0)) throw new Error("pause interval must be a positive number of seconds");
  return (Math.floor((t + EPS) / interval) + 1) * interval;
}

/** How many seconds of flight to show for `elapsedSeconds` of real time. */
export function frameAdvance(elapsedSeconds, playbackSpeed) {
  return Math.min(Math.max(elapsedSeconds, 0), MAX_FRAME_S) * playbackSpeed;
}

/** Keeps track of time, pausing and ghost markers for 1 or 2 flights. */
export class Playback {
  constructor(flights, { frameDt = 0.02, pauseInterval = 0.5, autoPause = false, visible, ghostTimes } = {}) {
    this.frameDt = frameDt;
    this.pauseInterval = pauseInterval;
    this.autoPause = autoPause;
    this.marks = []; // [path index, x, y, t] for every ghost marker, in the order added
    this.setFlights(flights, visible, ghostTimes);
  }

  // --- what is happening right now -----------------------------------------

  /** When the last visible ball *or* its no-air ghost lands (0 if none visible). */
  get endTime() {
    let end = 0;
    this.flights.forEach((f, i) => {
      if (this.visible[i]) end = Math.max(end, f.flightTime, this.ghostTime(i));
    });
    return end;
  }

  /** When path i's no-air ghost × lands (the no-air flight time). */
  ghostTime(i) {
    return this.ghostTimes[i];
  }

  get finished() {
    return this.t >= this.endTime - EPS;
  }

  /** Where ball i is at the current time (on the ground once it has landed). */
  state(i) {
    const f = this.flights[i];
    const landed = this.t >= f.flightTime - EPS;
    const j = landed ? f.t.length - 1 : f.indexAtTime(this.t);
    return { x: f.x[j], y: f.y[j], vx: f.vx[j], vy: f.vy[j], speed: f.speed(j), t: f.t[j], landed };
  }

  // --- controls -------------------------------------------------------------

  /** Move the clock forward by dt seconds (one frame if not given). Nothing while paused or finished. */
  advance(dt) {
    if (this.paused || this.finished) return;
    let target = this.t + (dt === undefined ? this.frameDt : dt);
    const stopHere = this.nextStop !== null && target >= this.nextStop - EPS;
    if (stopHere) target = this.nextStop;
    this.t = Math.min(target, this.endTime);
    if (stopHere && !this.finished) {
      // Count the next stop from the one we aimed at, so we never re-stop here.
      this.pauseHere(this.nextStop + this.pauseInterval);
    } else if (this.finished) {
      this.pauseHere();
    }
  }

  /** Play/Pause button: pause (leaving markers) or carry on; after the end, start again. */
  togglePause() {
    if (!this.paused) this.pauseHere();
    else if (this.finished) this.restart();
    else this.paused = false;
  }

  /** Step button: move to the next multiple of the pause interval and pause. */
  stepForward() {
    this.t = Math.min(nextPauseTime(this.t, this.pauseInterval), this.endTime);
    this.pauseHere();
  }

  /** Jump box: go to exactly time t, pause, and leave markers. */
  jumpTo(t) {
    this.t = this.clamp(t);
    this.pauseHere();
  }

  /** Time slider: go to time t and pause, without leaving markers. */
  scrubTo(t) {
    this.t = this.clamp(t);
    this.paused = true;
    this.updateNextStop();
  }

  /** Turn "pause every" on or off (and optionally change its spacing) at any time. */
  setAutoPause(on, interval) {
    this.autoPause = on;
    if (interval !== undefined) this.pauseInterval = interval;
    this.updateNextStop();
  }

  /** Show or hide path i right away (its flight is already stored). */
  setVisible(i, on) {
    this.visible[i] = on;
    if (this.t > this.endTime) {
      this.t = this.endTime;
      this.paused = true;
    }
    this.updateNextStop();
  }

  clearMarks() {
    this.marks = [];
  }

  /** Back to t = 0 and playing. Markers are kept. */
  restart() {
    this.t = 0;
    this.paused = false;
    this.updateNextStop();
  }

  /**
   * Use new flights and start from the beginning. ghostTimes[i] is when path
   * i's no-air ghost lands; leave it out and each ghost lands with its own ball.
   */
  setFlights(flights, visible, ghostTimes) {
    this.flights = [...flights];
    this.visible = visible ? [...visible] : this.flights.map(() => true);
    this.ghostTimes = ghostTimes ? [...ghostTimes] : this.flights.map((f) => f.flightTime);
    this.restart();
  }

  // --- helpers --------------------------------------------------------------

  clamp(t) {
    return Math.max(0, Math.min(t, this.endTime));
  }

  pauseHere(nextStop) {
    this.paused = true;
    this.flights.forEach((f, i) => {
      if (!this.visible[i] || f.flightTime < this.t - EPS) return; // hidden, or already landed
      const already = this.marks.some((m) => m[0] === i && Math.abs(m[3] - this.t) < EPS);
      if (!already) {
        const s = this.state(i);
        this.marks.push([i, s.x, s.y, this.t]);
      }
    });
    this.updateNextStop(nextStop);
  }

  updateNextStop(nextStop) {
    if (!this.autoPause) this.nextStop = null;
    else if (nextStop !== undefined) this.nextStop = nextStop;
    else this.nextStop = nextPauseTime(this.t, this.pauseInterval);
  }
}
