// The path equation with the selected path's numbers plugged in, split into
// pieces so the page can make each number clickable (a click jumps to its box).
//
// The same equation as the banner in flow-project's Python window:
//   r⃗(t) = (x0 + (v0 cos θ) t) î + (y0 + (v0 sin θ) t − ½ g t²) ĵ
// and, when that path has air on, the drag force:
//   F_drag = ½ · ρ · C_d · A · v² = K · v² N      (K = ½·ρ·C_d·A, worked out)
//
// Piece kinds: "text" (fixed symbols), "number" (clickable; `key` names its box),
// "worked" (a worked-out number you can't type into), "vector" (a letter drawn with an arrow on top).

import { dragConstant } from "./physics.js";
import { pyFormatG } from "./readout.js";

const roundTo = (x, places) => Number(x.toFixed(places));

/** Short form for a number someone typed: 20, 14.142, -3 (Python's _fmt). */
export function fmt(value) {
  let v = roundTo(value, 3);
  if (Math.abs(v) < 5e-4) v = 0;
  return pyFormatG(v, 6);
}

const text = (t) => ({ kind: "text", text: t });
const number = (key, t) => ({ kind: "number", key, text: t });

/** The path equation for path i. */
export function equationPieces(settings, i) {
  const { launch } = settings.paths[i];
  const x0 = fmt(roundTo(launch.x0, 2));
  const y0 = fmt(roundTo(launch.y0, 2));
  const v0 = fmt(roundTo(launch.v0, 2));
  const angle = `${fmt(roundTo(launch.angleDeg, 2))}°`;
  return [
    { kind: "vector", text: "r" }, text("(t) = ("), number("x0", x0), text(" + ("), number("v0", v0), text(" cos "), number("angleDeg", angle),
    text(") t) î + ("), number("y0", y0), text(" + ("), number("v0", v0), text(" sin "), number("angleDeg", angle),
    text(") t − ½ "), number("g", fmt(settings.g)), text(" t²) ĵ"),
  ];
}

/** The drag-force line for path i, or [] when that path has no air. */
export function dragPieces(settings, i) {
  const { air } = settings.paths[i];
  if (!air.on) return [];
  return [
    text("F_drag = ½ · "), number("rho", fmt(air.rho)), text(" · "), number("cd", fmt(air.cd)), text(" · "),
    number("area", pyFormatG(air.area, 4)), text(" · v² = "),
    { kind: "worked", text: pyFormatG(dragConstant(air), 3) }, // ½·ρ·C_d·A, from physics.js
    text(" · v² N"),
  ];
}
