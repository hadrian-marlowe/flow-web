// Drawing the flights on a <canvas>. No physics here: it only draws what the
// Playback says is happening (see playback.js) at the current moment.

import { exactPoint, labelSide } from "./readout.js";

// ---------------------------------------------------------------------------
// SETTINGS — how the plot looks
// ---------------------------------------------------------------------------
const MARGIN = { left: 48, right: 14, top: 12, bottom: 34 }; // px around the plot for the axis numbers
const BALL_RADIUS = 6; // px
const TRAIL_WIDTH = 2.5; // px
const ARROW_FRACTION = 0.15; // the fastest speed gets an arrow this fraction of the plot width
const FONT = "12px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif";
// ---------------------------------------------------------------------------

/** A function turning metres (x, y) into canvas pixels, y pointing up. */
export function toPixel([xmin, xmax, ymin, ymax], width, height) {
  return (x, y) => [((x - xmin) / (xmax - xmin)) * width, height - ((y - ymin) / (ymax - ymin)) * height];
}

/** Round axis numbers (steps of 1, 2 or 5 × a power of ten) between lo and hi. */
export function niceTicks(lo, hi, count = 5) {
  const raw = (hi - lo) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const frac = raw / mag;
  const step = (frac < 1.5 ? 1 : frac < 3 ? 2 : frac < 7 ? 5 : 10) * mag;
  const ticks = [];
  for (let k = Math.ceil(lo / step - 1e-9); k * step <= hi + 1e-9; k++) ticks.push(Number((k * step).toFixed(10)));
  return ticks;
}

// Each flight's top speed, worked out once (a thick-fluid flight can have a million samples).
const topSpeeds = new WeakMap();
function topSpeed(flight) {
  if (!topSpeeds.has(flight)) {
    let best = 0;
    for (let j = 0; j < flight.t.length; j++) best = Math.max(best, flight.speed(j));
    topSpeeds.set(flight, best);
  }
  return topSpeeds.get(flight);
}

const cssColor = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** Draws one or two flights, their trails, and (in full controls) arrows, numbers, × and markers. */
export class FlightCanvas {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
  }

  /** Match the canvas's pixels to its size on screen (sharp on high-resolution screens). */
  fitToBox() {
    const ratio = window.devicePixelRatio || 1;
    const { width, height } = this.canvas.getBoundingClientRect();
    if (this.canvas.width !== Math.round(width * ratio) || this.canvas.height !== Math.round(height * ratio)) {
      this.canvas.width = Math.round(width * ratio);
      this.canvas.height = Math.round(height * ratio);
    }
    this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    return { width, height };
  }

  /**
   * Draw the current moment. options: {arrows, labels, cross, marks, axisNames}
   * (the main view turns them all off; the full controls turn them on).
   */
  draw(playback, settings, limits, options = {}) {
    const { width, height } = this.fitToBox();
    const ctx = this.ctx;
    const plotW = width - MARGIN.left - MARGIN.right;
    const plotH = height - MARGIN.top - MARGIN.bottom;
    const inner = toPixel(limits, plotW, plotH);
    const px = (x, y) => {
      const [a, b] = inner(x, y);
      return [a + MARGIN.left, b + MARGIN.top];
    };
    const colors = [cssColor("--no-air"), cssColor("--air")];
    const ink = cssColor("--mute") || "#5b6570";
    ctx.clearRect(0, 0, width, height);
    ctx.font = FONT;

    this.drawAxes(ctx, limits, px, ink, plotW, plotH, options.axisNames || ["distance (m)", "height (m)"]);

    ctx.save();
    ctx.beginPath();
    ctx.rect(MARGIN.left, MARGIN.top, plotW, plotH);
    ctx.clip();

    const [xmin, xmax] = limits;
    const fastest = Math.max(1e-9, ...playback.flights.filter((_, i) => playback.visible[i]).map(topSpeed));
    const arrowPx = (ARROW_FRACTION * plotW) / fastest; // pixels per m/s, the same both ways

    // With two balls showing, the higher one's numbers go above it and the lower
    // one's below it, so the two sets never sit on top of each other (as in Python).
    const shown = playback.flights.map((_, i) => i).filter((i) => playback.visible[i]);
    const highest = shown.length > 1 ? shown.reduce((a, b) => (playback.state(b).y > playback.state(a).y ? b : a)) : null;

    playback.flights.forEach((flight, i) => {
      if (!playback.visible[i]) return;
      const s = playback.state(i);
      const last = s.landed ? flight.t.length - 1 : flight.indexAtTime(playback.t);
      ctx.strokeStyle = colors[i];
      ctx.fillStyle = colors[i];

      // the trail so far
      ctx.lineWidth = TRAIL_WIDTH;
      ctx.beginPath();
      const stride = Math.max(1, Math.floor(last / 2000)); // long flights: skip points we can't see anyway
      for (let j = 0; j <= last; j += stride) {
        const [a, b] = px(flight.x[j], flight.y[j]);
        if (j === 0) ctx.moveTo(a, b);
        else ctx.lineTo(a, b);
      }
      ctx.lineTo(...px(s.x, s.y));
      ctx.stroke();

      // the no-air ×: where the textbook equation says the ball would be
      if (options.cross) {
        const [ex, ey] = px(...exactPoint(playback, i, settings.paths[i].launch, settings.g));
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(ex - 5, ey - 5); ctx.lineTo(ex + 5, ey + 5);
        ctx.moveTo(ex - 5, ey + 5); ctx.lineTo(ex + 5, ey - 5);
        ctx.stroke();
      }

      // the ball
      const [bx, by] = px(s.x, s.y);
      ctx.beginPath();
      ctx.arc(bx, by, BALL_RADIUS, 0, 2 * Math.PI);
      ctx.fill();

      if (options.arrows) {
        drawArrow(ctx, bx, by, bx + s.vx * arrowPx, by);
        drawArrow(ctx, bx, by, bx, by - s.vy * arrowPx);
      }
      if (options.labels) {
        const side = labelSide(s.x, xmin, xmax);
        const offset = 10 + Math.abs(s.vx) * arrowPx;
        ctx.textAlign = side === "right" ? "left" : "right";
        const lx = side === "right" ? bx + offset : bx - offset;
        let ly = by + 4; // one ball: numbers beside it
        if (highest !== null) ly = i === highest ? by - 30 : by + 20;
        ctx.fillText(`vx ${s.vx.toFixed(1)}  vy ${s.vy >= 0 ? "+" : ""}${s.vy.toFixed(1)}`, lx, ly);
        ctx.fillText(`v ${s.speed.toFixed(1)}`, lx, ly + 14);
      }
    });

    if (options.marks) {
      ctx.fillStyle = ink;
      ctx.textAlign = "center";
      for (const [, x, y, t] of playback.marks) {
        const [a, b] = px(x, y);
        ctx.beginPath();
        ctx.arc(a, b, 3, 0, 2 * Math.PI);
        ctx.fill();
        ctx.fillText(`${t.toFixed(2)} s`, a, b - 8);
      }
    }
    ctx.restore();
  }

  drawAxes(ctx, [xmin, xmax, ymin, ymax], px, ink, plotW, plotH, [xName, yName]) {
    ctx.strokeStyle = cssColor("--line") || "#d9dde2";
    ctx.fillStyle = ink;
    ctx.lineWidth = 1;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    for (const x of niceTicks(xmin, xmax, Math.max(2, Math.floor(plotW / 90)))) {
      const [a] = px(x, 0);
      ctx.beginPath(); ctx.moveTo(a, MARGIN.top); ctx.lineTo(a, MARGIN.top + plotH); ctx.stroke();
      ctx.fillText(String(x), a, MARGIN.top + plotH + 4);
    }
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (const y of niceTicks(ymin, ymax, Math.max(2, Math.floor(plotH / 60)))) {
      const [, b] = px(0, y);
      ctx.beginPath(); ctx.moveTo(MARGIN.left, b); ctx.lineTo(MARGIN.left + plotW, b); ctx.stroke();
      ctx.fillText(String(y), MARGIN.left - 6, b);
    }
    // the ground
    const [, groundY] = px(0, 0);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(MARGIN.left, groundY); ctx.lineTo(MARGIN.left + plotW, groundY); ctx.stroke();
    // axis names
    ctx.textAlign = "right";
    ctx.textBaseline = "bottom";
    ctx.fillText(xName, MARGIN.left + plotW, MARGIN.top + plotH + 32);
    ctx.save();
    ctx.translate(12, MARGIN.top);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = "right";
    ctx.fillText(yName, 0, 0);
    ctx.restore();
    ctx.textBaseline = "alphabetic";
  }
}

function drawArrow(ctx, x1, y1, x2, y2) {
  const length = Math.hypot(x2 - x1, y2 - y1);
  if (length < 2) return;
  const angle = Math.atan2(y2 - y1, x2 - x1);
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.lineTo(x2 - 7 * Math.cos(angle - 0.4), y2 - 7 * Math.sin(angle - 0.4));
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - 7 * Math.cos(angle + 0.4), y2 - 7 * Math.sin(angle + 0.4));
  ctx.stroke();
}
