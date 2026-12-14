// The full-controls panel: everything the Python window has, for people who
// want all of it. Two paths with their own launch and air settings, gravity,
// the equation with your numbers in it, axes, arrows, markers and the full readout.
//
// No physics here. Every change goes through settings.js and page.apply(),
// the same way the main view's boxes do.

import { diameterCmFromArea } from "./physics.js";
import { dragPieces, equationPieces, fmt } from "./equation.js";
import { launchValues, parseNumber, validateWorld } from "./launch.js";
import { airReadout, fullReadoutRows, gap, noAirRange, pyFormatG } from "./readout.js";
import { withAirOn, withAirValue, withGravity, withPathBOn, withPathValue } from "./settings.js";

// ---------------------------------------------------------------------------
// SETTINGS
// ---------------------------------------------------------------------------
// The fold-out sections, top to bottom, and which start open (same as the Python window).
const SECTIONS = [
  { name: "launch", title: "Launch", openAtStart: true },
  { name: "air", title: "Air resistance", openAtStart: true },
  { name: "gravity", title: "Gravity", openAtStart: false },
  { name: "view", title: "View", openAtStart: false },
  { name: "readout", title: "Readout", openAtStart: true },
];
export const GRAVITY_PRESETS = [["Earth", 9.8], ["Moon", 1.6], ["Mars", 3.7], ["Jupiter", 24.8]];
export const SPEEDS = [0.25, 0.5, 1]; // playback speed choices (1 = real time)
// ---------------------------------------------------------------------------

export const LAUNCH_KEYS = ["x0", "y0", "v0", "angleDeg", "vx", "vy"];
export const AIR_KEYS = ["rho", "d", "area", "cd", "mass"];

// Row labels: the everyday word, then the symbol, then the unit.
export const ROW_LABELS = {
  x0: "starting x (x0) m",
  y0: "starting height (y0) m",
  v0: "speed (v0) m/s",
  angleDeg: "angle (θ) °",
  vx: "horizontal speed (vx) m/s",
  vy: "vertical speed (vy) m/s",
  rho: "density (ρ) kg/m³",
  d: "diameter (d) cm",
  area: "area (A) m²",
  cd: "drag coefficient (C_d)",
  mass: "mass (m) kg",
};

/** The panel's sections, in order. */
export function panelSections() {
  return SECTIONS.map((s) => ({ ...s }));
}

/**
 * Closing the panel: the main view has no axis boxes, no "pause every" and no
 * arrows or markers, so turn all of those back to normal. The throw settings
 * (speed, angle, air, gravity...) are kept.
 */
export function backToMainView(page) {
  page.setDrawOptions({ arrows: false, labels: false, cross: false, marks: false });
  page.autoFit();
  page.playback.setAutoPause(false);
}

/** Connect the panel in `root` to the page (see sim.js). */
export function attachFullControls(page, root) {
  const $ = (selector) => root.querySelector(selector);
  const $$ = (selector) => [...root.querySelectorAll(selector)];
  const box = (path, key) => $(`input[data-path="${path}"][data-key="${key}"]`);
  const gBox = $('input[data-key="g"]');
  const slider = $("#time-slider");
  let selectedPath = 1; // the equation starts on Path B, the ball with air
  let sliding = false;

  // --- opening and closing ------------------------------------------------------

  function open() {
    page.fullControlsOpen = true;
    root.body.classList.add("full-open");
    page.setDrawOptions(viewOptions());
    $("#pause-every").checked = page.playback.autoPause; // off again after closing
    writeAxisBoxes();
    page.refresh();
  }

  function close() {
    page.fullControlsOpen = false;
    root.body.classList.remove("full-open");
    backToMainView(page);
    page.refresh();
  }

  $("#open-full-controls").addEventListener("click", open);
  $("#close-full-controls").addEventListener("click", close);
  root.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && page.fullControlsOpen) close();
  });

  // --- writing the boxes from the settings ------------------------------------------

  function writeBoxes() {
    const s = page.settings;
    s.paths.forEach(({ launch, air }, i) => {
      const values = launchValues(launch);
      for (const key of LAUNCH_KEYS) box(i, key).value = fmt(values[key]);
      box(i, "rho").value = pyFormatG(air.rho, 6);
      box(i, "d").value = pyFormatG(diameterCmFromArea(air.area), 6);
      box(i, "area").value = pyFormatG(air.area, 4);
      box(i, "cd").value = pyFormatG(air.cd, 6);
      box(i, "mass").value = pyFormatG(air.mass, 6);
      $(`input[data-air-on="${i}"]`).checked = air.on;
      for (const key of AIR_KEYS) box(i, key).classList.toggle("off", !air.on); // grey while air is off
      if (i === 1) for (const key of [...LAUNCH_KEYS, ...AIR_KEYS]) box(i, key).classList.toggle("path-off", !s.pathBOn);
    });
    $("#show-path-b").checked = s.pathBOn;
    gBox.value = fmt(s.g);
    writeAxisBoxes();
    writeEquation();
  }

  function writeAxisBoxes() {
    page.limits.forEach((value, k) => {
      $(`input[data-axis="${["xmin", "xmax", "ymin", "ymax"][k]}"]`).value = fmt(Number(value.toFixed(1)));
    });
  }

  // --- the equation banner ---------------------------------------------------------

  function renderPieces(container, pieces) {
    container.replaceChildren(...pieces.map((piece) => {
      const span = document.createElement(piece.kind === "number" ? "button" : "span");
      span.textContent = piece.text;
      span.className = `eq-${piece.kind}`;
      if (piece.kind === "number") {
        span.type = "button";
        span.title = "change this number";
        span.style.color = piece.key === "g" ? "" : `var(${selectedPath === 0 ? "--no-air" : "--air"})`;
        span.addEventListener("click", () => jumpToBox(piece.key));
      }
      return span;
    }));
  }

  function writeEquation() {
    renderPieces($("#equation"), equationPieces(page.settings, selectedPath));
    const drag = dragPieces(page.settings, selectedPath);
    renderPieces($("#drag-line"), drag);
    $("#drag-line").hidden = drag.length === 0;
    for (const button of $$("[data-select-path]")) {
      button.classList.toggle("selected", Number(button.dataset.selectPath) === selectedPath);
    }
  }

  /** A number in the equation was clicked: open its section, then focus and highlight its box. */
  function jumpToBox(key) {
    const target = key === "g" ? gBox : box(selectedPath, key);
    target.closest("details").open = true;
    target.classList.add("highlight");
    target.focus();
    target.select();
    target.addEventListener("blur", () => target.classList.remove("highlight"), { once: true });
  }

  for (const button of $$("[data-select-path]")) {
    button.addEventListener("click", () => {
      selectedPath = Number(button.dataset.selectPath);
      writeEquation();
    });
  }

  // --- boxes and tick boxes ----------------------------------------------------------

  const confirmOnEnter = (input) => input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") input.blur(); // Enter confirms the box (fires "change")
  });
  const apply = (result) => page.apply(result, { withPath: true });

  for (const i of [0, 1]) {
    for (const key of LAUNCH_KEYS) {
      const input = box(i, key);
      confirmOnEnter(input);
      input.addEventListener("change", () => apply(withPathValue(page.settings, i, key, input.value)));
    }
    for (const key of AIR_KEYS) {
      const input = box(i, key);
      confirmOnEnter(input);
      input.addEventListener("change", () => apply(withAirValue(page.settings, i, key, input.value)));
    }
    $(`input[data-air-on="${i}"]`).addEventListener("change", (event) =>
      apply({ settings: withAirOn(page.settings, i, event.target.checked) }));
  }
  $("#show-path-b").addEventListener("change", (event) => apply({ settings: withPathBOn(page.settings, event.target.checked) }));

  confirmOnEnter(gBox);
  gBox.addEventListener("change", () => apply(withGravity(page.settings, gBox.value)));
  for (const button of $$("[data-gravity]")) {
    button.addEventListener("click", () => apply(withGravity(page.settings, button.dataset.gravity)));
  }

  // --- view: axes and what to draw ------------------------------------------------------

  for (const input of $$("input[data-axis]")) {
    confirmOnEnter(input);
    input.addEventListener("change", () => {
      const values = ["xmin", "xmax", "ymin", "ymax"].map((name) => parseNumber($(`input[data-axis="${name}"]`).value));
      if (values.includes(null)) {
        page.showStatus(`axes: '${input.value}' is not a number`);
        writeAxisBoxes();
        return;
      }
      const problem = validateWorld(page.settings.g, ...values);
      if (problem) {
        page.showStatus(problem);
        writeAxisBoxes();
        return;
      }
      page.showStatus("");
      page.setLimits(values);
    });
  }
  $("#autofit").addEventListener("click", () => {
    page.autoFit();
    writeAxisBoxes();
  });

  function viewOptions() {
    const shown = Object.fromEntries($$("input[data-show]").map((c) => [c.dataset.show, c.checked]));
    return { ...shown, marks: true };
  }
  for (const check of $$("input[data-show]")) {
    check.addEventListener("change", () => page.setDrawOptions(viewOptions()));
  }

  // --- the playback bar ---------------------------------------------------------------

  const pb = () => page.playback;
  $("#step").addEventListener("click", () => pb().stepForward());
  $("#clear-marks").addEventListener("click", () => pb().clearMarks());

  function readInterval() {
    const value = parseNumber($("#pause-interval").value);
    if (value === null || value <= 0) {
      page.showStatus("pause every: type a positive number of seconds");
      $("#pause-interval").value = fmt(pb().pauseInterval);
      return null;
    }
    page.showStatus("");
    return value;
  }
  $("#pause-every").addEventListener("change", (event) => pb().setAutoPause(event.target.checked));
  confirmOnEnter($("#pause-interval"));
  $("#pause-interval").addEventListener("change", () => {
    const value = readInterval();
    if (value !== null) pb().setAutoPause(pb().autoPause, value);
  });

  function jump() {
    const value = parseNumber($("#jump-to").value);
    if (value === null) {
      page.showStatus(`jump to t: '${$("#jump-to").value}' is not a number`);
      return;
    }
    page.showStatus("");
    pb().jumpTo(value);
  }
  $("#jump-go").addEventListener("click", jump);
  $("#jump-to").addEventListener("keydown", (event) => {
    if (event.key === "Enter") jump();
  });

  for (const radio of $$('input[name="speed"]')) {
    radio.checked = Number(radio.value) === page.playbackSpeed;
    radio.addEventListener("change", () => page.setPlaybackSpeed(Number(radio.value)));
  }

  slider.addEventListener("input", () => {
    sliding = true;
    pb().scrubTo((Number(slider.value) / Number(slider.max)) * pb().endTime); // scrubbing pauses, no markers
  });
  slider.addEventListener("change", () => { sliding = false; });

  // --- every frame: the slider, the clock and the full readout -------------------------------

  function everyFrame() {
    if (!page.fullControlsOpen) return;
    const playback = pb();
    if (!sliding) slider.value = playback.endTime > 0 ? String((playback.t / playback.endTime) * Number(slider.max)) : "0";
    $("#clock").textContent = `t = ${playback.t.toFixed(2)} s${playback.paused ? " (paused)" : ""}`;
    writeReadout();
  }

  function writeReadout() {
    const s = page.settings;
    const playback = pb();
    const shown = (i) => playback.visible[i];
    const states = playback.flights.map((_, i) => (shown(i) ? playback.state(i) : null));
    const flights = playback.flights.map((f, i) => (shown(i) ? f : null));
    const gaps = playback.flights.map((_, i) => (shown(i) ? gap(playback, i, s.paths[i].launch, s.g) : null));
    const extras = playback.flights.map((f, i) => (shown(i)
      ? airReadout(states[i], f, s.paths[i].air, s.g, noAirRange(playback, i, s.paths[i].launch, s.g))
      : null));
    const rows = fullReadoutRows(states, flights, gaps, extras);
    $("#full-readout").innerHTML =
      `<tr><th></th><th style="color: var(--no-air)">A</th><th style="color: var(--air)">B</th></tr>` +
      rows.map((r) => `<tr><th>${r.label}</th>${r.cells.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("");
  }

  page.onChange(writeBoxes);
  page.onFrame(everyFrame);
  writeBoxes();
}
