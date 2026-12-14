// The project page: connects the boxes and buttons to the settings, runs the
// animation, and keeps the readout up to date.
//
// No physics here. The physics is in physics.js (lines marked // PHYSICS:).

import { FlightCanvas } from "./draw.js";
import { Playback, frameAdvance } from "./playback.js";
import { autoLimits, buoyancyWarnings, mainReadoutRows, pyFormatG } from "./readout.js";
import { MAIN_KEYS, buildFlights, makeSettings, mainValues, withMainValue, withPreset } from "./settings.js";

// ---------------------------------------------------------------------------
// SETTINGS
// ---------------------------------------------------------------------------
const PLAYBACK_SPEED = 0.5; // 0.5 = half of real time, so visitors can follow the ball
const DT = 0.001; // s, the time slice for the physics (thick fluids get finer ones automatically)
// ---------------------------------------------------------------------------

const visibleOf = (settings) => [true, settings.pathBOn];

/** Start the page. Returns the page object that the full controls (full-controls.js) use. */
export function startPage(root) {
  const $ = (selector) => root.querySelector(selector);
  const canvas = new FlightCanvas($("#sim-canvas"));
  const boxes = Object.fromEntries(MAIN_KEYS.map((key) => [key, $(`input[data-key="${key}"]`)]));
  const statusLines = [...root.querySelectorAll(".status")];
  const notes = $("#buoyancy-notes");
  const playButton = $("#play");
  const listeners = [];
  const frameListeners = [];

  const first = buildFlights(makeSettings(), DT);
  const page = {
    settings: makeSettings(),
    playback: new Playback(first.flights, { visible: [true, true], ghostTimes: first.ghostTimes }),
    limits: autoLimits(first.flights),
    axesLocked: false, // true once someone types their own axis limits (full controls)
    drawOptions: { arrows: false, labels: false, cross: false, marks: false },
    playbackSpeed: PLAYBACK_SPEED,
    fullControlsOpen: false,

    /**
     * Use new settings if they work: {settings} from a with… function, or {error}.
     * On any problem the old settings and flights stay and the message shows.
     * withPath: true puts "Path A: " in messages (the full controls).
     */
    apply(result, { withPath = false } = {}) {
      if (result.error) return fail(result.error);
      const built = buildFlights(result.settings, DT, { withPath });
      if (built.error) return fail(built.error);
      page.settings = result.settings;
      page.playback.setFlights(built.flights, visibleOf(page.settings), built.ghostTimes);
      if (!page.axesLocked) page.limits = autoLimits(page.visibleFlights());
      showStatus("");
      refresh();
      return true;
    },

    visibleFlights() {
      return page.playback.flights.filter((_, i) => page.playback.visible[i]);
    },
    setLimits(limits) {
      page.limits = limits;
      page.axesLocked = true;
    },
    autoFit() {
      page.axesLocked = false;
      page.limits = autoLimits(page.visibleFlights());
    },
    setDrawOptions(options) {
      page.drawOptions = { ...page.drawOptions, ...options };
    },
    setPlaybackSpeed(speed) {
      page.playbackSpeed = speed;
    },
    showStatus,
    /** Call fn after every change of settings (the full controls use this to rewrite their boxes). */
    onChange(fn) {
      listeners.push(fn);
    },
    /** Call fn after every animation frame (the full controls update their readout and slider). */
    onFrame(fn) {
      frameListeners.push(fn);
    },
    refresh,
    redraw,
  };

  function fail(message) {
    showStatus(message);
    refresh(); // puts the last good numbers back in the boxes
    return false;
  }

  function showStatus(message) {
    for (const line of statusLines) line.textContent = message;
  }

  /** Rewrite the boxes, legend and buoyancy notes from the current settings. */
  function refresh() {
    const values = mainValues(page.settings);
    for (const key of MAIN_KEYS) boxes[key].value = pyFormatG(values[key], 6);
    const warnings = buoyancyWarnings(page.settings, { withPath: page.fullControlsOpen });
    notes.hidden = warnings.length === 0;
    notes.textContent = warnings.join(" ");
    drawLegend();
    for (const fn of listeners) fn();
  }

  // What each path is called on screen: "no air" / "with air" (plus A/B if both are the same).
  function pathNames() {
    const words = page.settings.paths.map(({ air }) => (air.on ? "with air" : "no air"));
    if (words[0] === words[1] || page.fullControlsOpen) return words.map((w, i) => `${"AB"[i]}: ${w}`);
    return words;
  }

  function drawLegend() {
    const legend = $("#legend");
    legend.replaceChildren();
    pathNames().forEach((name, i) => {
      if (!page.playback.visible[i]) return;
      const item = document.createElement("span");
      item.style.setProperty("--c", i === 0 ? "var(--no-air)" : "var(--air)");
      item.textContent = name;
      legend.append(item);
    });
  }

  function drawReadout() {
    const pb = page.playback;
    const states = pb.flights.map((_, i) => (pb.visible[i] ? pb.state(i) : null));
    const rows = mainReadoutRows(states, page.settings.paths.map((p) => p.launch.x0));
    const table = $("#readout");
    const names = pathNames();
    const head = `<tr><th></th>${rows.map((r) => `<th>${r.label}</th>`).join("")}</tr>`;
    const body = states.map((s, i) => (s === null ? "" :
      `<tr><td style="color: var(${i === 0 ? "--no-air" : "--air"})">${names[i]}</td>` +
      `${rows.map((r) => `<td>${r.cells[i]}</td>`).join("")}</tr>`)).join("");
    table.innerHTML = head + body;
  }

  function redraw() {
    canvas.draw(page.playback, page.settings, page.limits, page.drawOptions);
    drawReadout();
    const pb = page.playback;
    playButton.textContent = pb.paused ? (pb.finished ? "Play again" : "Play") : "Pause";
    for (const fn of frameListeners) fn();
  }

  // --- boxes and buttons --------------------------------------------------------

  for (const key of MAIN_KEYS) {
    const box = boxes[key];
    box.addEventListener("change", () => page.apply(withMainValue(page.settings, key, box.value)));
    box.addEventListener("keydown", (event) => {
      if (event.key === "Enter") box.blur(); // Enter confirms the box (fires "change")
    });
  }
  for (const button of root.querySelectorAll("button[data-preset]")) {
    button.addEventListener("click", () => page.apply({ settings: withPreset(page.settings, button.dataset.preset) }));
  }
  playButton.addEventListener("click", () => page.playback.togglePause());
  $("#replay").addEventListener("click", () => page.playback.restart());

  // --- the animation loop ---------------------------------------------------------

  let lastTime = null;
  function tick(now) {
    const elapsed = lastTime === null ? 0 : (now - lastTime) / 1000;
    lastTime = now;
    page.playback.advance(frameAdvance(elapsed, page.playbackSpeed)); // never more than 0.1 s of real time per frame
    redraw();
    requestAnimationFrame(tick);
  }

  refresh();
  requestAnimationFrame(tick);
  return page;
}
