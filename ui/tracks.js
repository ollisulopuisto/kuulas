// Track and bus headers beside the timeline: name, kind, M, S, bus, gain, pan.
// Rows are built once and updated in place, never rebuilt while a slider is
// dragged (rebuilding would drop the pointer capture). Slider drags go through
// the editor: the value shows at once, the edit carries a coalesce key and the
// whole drag is one undo step.

import { bindToggle } from "./ab-value.js";
import { busRoleStatus, roleDiffers } from "./bus-role.js";
import { busSoloEdits } from "./bus-solo.js";
import { bindDialRange } from "./dial-range.js";
import { inactiveTracks } from "./focus-layout.js";
import { busHues, busLetter } from "./grammar.js";
import { detectPlatform, formatDb, formatNumber, t } from "./i18n.js";
import { addBusForTrack, NEW_BUS } from "./inspector-track.js";
import { truncateMiddle } from "./labels.js";
import { setLaneInset } from "./lane-insets.js";
import { dragLaneHeight, dragStarted } from "./lane-sizing.js";
import { layoutFor } from "./lanes.js";
import { contextualReadout, readoutText, trackReadout } from "./loudness-readout.js";
import { modClick } from "./modifiers.js";
import { monoTag } from "./mono-ask.js";
import { MUSIC_HUE, trackHues } from "./paint.js";
import { coalesceKey, patchBus, patchSolo, patchTrack } from "./provisional.js";
import { trackDropIndex } from "./track-drop.js";
import {
  initialTrackFlyoutState,
  openTrackFlyoutId,
  TRACK_FLYOUT_CLOSE_DELAY_MS,
  trackFlyoutReducer,
} from "./track-header-flyout.js";
import { moveToIndex } from "./track-order.js";
import { parseDbText, parsePanText } from "./value-edit.js";

const GAIN = { min: -60, max: 12, step: 0.1 };
const PAN = { min: -100, max: 100, step: 1 };
// Below this height show the name + loudness dot; exact controls stay in Inspector.
// Never expose half-clipped level rows when users shrink lanes.
const COMPACT_BELOW_PX = 40;
// The approved hover rule (owner, 2026-11-19): the card opens only from the
// strip or the name pill, after ~120 ms of intent; leaving gives a ~250 ms
// grace; a name click pins it until a click elsewhere or Escape.
const HEADER_OPEN_INTENT_MS = 120;
const HEADER_CLOSE_GRACE_MS = 250;
/** A press this soon after a bus card opens, with the pointer not moved, is not meant for a control. */
const BUS_FIRST_PRESS_MS = 300;
/** Below the smallest lane a user can size (lanes.js MIN_LANE) a header is a focus-mode strip
 *  (WP28): the name only, small. */
const STRIP_BELOW_PX = 24;
// On a lane this tall the collapsed name pill sits above the control pill (name 22 + gap 6 +
// control pill 100 = 128; owner sketch, 2026-11-29), else to its right.
const NAME_TOP_FROM_PX = 130;

/** "L 30", "R 30" or "C" for a pan in -1..1. */
// A committed rename needs a non-empty, actually-changed name; a blanked or
// untouched field just closes (shared by track and bus header rename).
export function renamedName(value, current) {
  const name = value.trim();
  return name && name !== current ? name : null;
}

export function panText(pan) {
  const percent = Math.round(pan * 100);
  if (percent === 0) return t("ui.pan.center");
  return t(percent < 0 ? "ui.pan.left" : "ui.pan.right", {
    value: formatNumber(Math.abs(percent)),
  });
}

function kindLabel(kind) {
  const key = `ui.track.kind.${kind}`;
  const text = t(key);
  return text === key ? kind : text;
}

/** The kind tag's icon class, text (for screen readers) and tooltip. */
function paintTag(tag, kind) {
  tag.className = `tag kind-${kind}`;
  tag.textContent = kindLabel(kind);
  tag.title = t("ui.track.kind.cycle", { kind: kindLabel(kind) });
}

function el(tag, className, attrs = {}) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
  return node;
}

function toggle(label, shortLabel, kind) {
  const button = el("button", `ms-button ${kind}`, {
    type: "button",
    "aria-pressed": "false",
    title: label,
  });
  button.textContent = shortLabel;
  button.setAttribute("aria-label", label);
  return button;
}

function slider(label, range) {
  const wrap = el("label", `slider-control ${range === PAN ? "control-pan" : "control-gain"}`);
  const input = el("input", "", {
    type: "range",
    min: range.min,
    max: range.max,
    step: range.step,
    "aria-label": label,
  });
  const output = el("output", "", { "aria-label": label });
  const caption = el("span", "slider-caption", { "aria-hidden": "true" });
  caption.textContent = t(range === PAN ? "ui.control.pan" : "ui.control.level");
  wrap.append(caption, input, output);
  const paintDial = bindDialRange(input, () => wrap.classList.contains("dial"));
  return { wrap, input, output, paintDial };
}

/**
 * Double-click a gain or pan readout to type an exact value (owner, 2026-10-18): Enter or leaving the
 * field applies it, Esc keeps the old value, and text that is not a value keeps it too.
 * (The slider's own double-click flips between the default and the last custom value, and
 * Alt+double-click on either resets: ab-value.js.)
 * `parse(text)` -> the value or null; `current()` the value now; `text(value)` what to show in the
 * field; `scale` converts the value to the slider's units.
 */
function editableReadout(control, { parse, current, text, format, write, scale = 1 }) {
  const { input, output } = control;
  output.title = t("ui.readout.type_hint");
  input.addEventListener("keydown", (event) => {
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === "Enter" && !event.shiftKey && !event.altKey) {
      event.preventDefault();
      output.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    }
  });
  output.addEventListener("dblclick", (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (output.querySelector("input")) return;
    if (event.altKey) {
      // Alt+double-click resets to the default and forgets the custom value, here as on the slider.
      input.dispatchEvent(new MouseEvent("dblclick", { altKey: true }));
      return;
    }
    const field = el("input", "readout-edit", {
      type: "text",
      inputmode: "decimal",
      "aria-label": output.getAttribute("aria-label") ?? "",
    });
    field.value = text(current());
    const shown = output.textContent;
    output.textContent = "";
    output.append(field);
    field.focus();
    field.select();
    let done = false;
    const finish = (apply) => {
      if (done) return;
      done = true;
      const value = apply ? parse(field.value) : null;
      field.remove();
      if (value === null) {
        output.textContent = shown;
        return;
      }
      input.value = String(value * scale);
      output.textContent = format(value);
      write(value);
    };
    field.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === "Enter") finish(true);
      else if (e.key === "Escape") finish(false);
    });
    field.addEventListener("blur", () => finish(true));
  });
}

/**
 * Default/custom toggle on a slider (ab-value.js): a tick on the track marks
 * the remembered value, and the tooltip says what it was.
 */
function toggleable(control, { key, fallback, read, write, format, scale = 1 }) {
  const { input, wrap, output } = control;
  bindToggle(input, {
    key,
    fallback,
    read,
    write(value) {
      // The focused slider is not refreshed by update(): show the new value now.
      input.value = String(value * scale);
      output.textContent = format(value);
      write(value);
    },
    marker(stored) {
      wrap.classList.toggle("has-ab", stored !== null);
      if (stored === null) {
        input.title = "";
        return;
      }
      const min = Number(input.min);
      const max = Number(input.max);
      wrap.style.setProperty("--ab-at", `${((stored * scale - min) / (max - min)) * 100}%`);
      input.title = t("ui.ab.was", { value: format(stored) });
    },
  });
}

/**
 * Show a long name shortened in the middle (Finnish names run long, and the
 * end often tells tracks apart: "Anna · varam…foni"); the tooltip and the
 * accessible name keep it whole.
 */
function fitName(node, full) {
  node.textContent = full;
  node.title = full;
  node.setAttribute("aria-label", full);
  if (node.clientWidth === 0 || node.scrollWidth <= node.clientWidth) return;
  let low = 4;
  let high = full.length - 1;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    node.textContent = truncateMiddle(full, mid);
    if (node.scrollWidth <= node.clientWidth) low = mid;
    else high = mid - 1;
  }
  node.textContent = truncateMiddle(full, low);
}

/**
 * The loudness readout: "−21,3 / −19 LUFS" tinted ok / notice / warn. The tooltip says what it is
 * and carries the numbers, which is all a compact header shows (a tinted dot, see style.css).
 */
function paintLoudness(node, readout) {
  const text = readoutText(readout, formatNumber, t);
  node.hidden = readout.phase === "none";
  node.textContent = text;
  node.dataset.state = readout.phase === "value" ? readout.state : "none";
  node.classList.toggle("stale", Boolean(readout.stale));
  const tip = t("ui.loudness.readout.tip");
  node.title = readout.phase === "value" ? `${text}. ${tip}` : tip;
}

export function createTrackHeaders({ root, editor, actions, onBusCreated = () => {} }) {
  let signature = "";
  let reorderSerial = 0;
  let rows = new Map();
  let flyoutState = initialTrackFlyoutState();
  let closeTimer = null;
  const doc = root.ownerDocument;
  const flyoutLayer = el("div", "track-flyout-layer", { "aria-live": "off" });
  doc.body.append(flyoutLayer);

  const cancelClose = () => {
    if (closeTimer !== null) window.clearTimeout(closeTimer);
    closeTimer = null;
  };
  const positionFlyout = () => {
    const openId = openTrackFlyoutId(flyoutState);
    const parts = openId ? rows.get(openId) : null;
    if (!parts?.flyout || parts.flyout.hidden) return;
    // The popover attaches under the expanded card, as wide as the card but at
    // least wide enough for the bus picker; it never leaves the viewport.
    const card = parts.node.querySelector(".th-card");
    const rect = (card ?? parts.node).getBoundingClientRect();
    const flyout = parts.flyout;
    flyout.style.height = "auto";
    const width = Math.min(Math.max(240, Math.round(rect.width)), window.innerWidth - 16);
    let top = Math.min(rect.bottom + 6, window.innerHeight - 128);
    const grip = parts.node.querySelector(".lane-grip");
    const gripRect = grip?.getBoundingClientRect();
    // No usable space between the card and grip: attach after the grip,
    // rather than letting the minimum-height flyout cover the resize target.
    if (gripRect && top <= gripRect.bottom && gripRect.top - 4 - top < 32)
      top = gripRect.bottom + 4;
    flyout.style.left = `${Math.min(Math.max(8, rect.left), window.innerWidth - width - 8)}px`;
    flyout.style.top = `${Math.max(8, top)}px`;
    flyout.style.width = `${width}px`;
    let maxHeight = Math.max(120, window.innerHeight - Math.max(8, top) - 8);
    // The lane's resize grip stays grabbable: the popover stops above it and
    // scrolls instead of covering it.
    const room = gripRect ? gripRect.top - 4 - top : Infinity;
    if (Number.isFinite(room) && room > 0) maxHeight = Math.min(maxHeight, room);
    flyout.style.maxHeight = `${maxHeight}px`;
  };
  const syncFlyout = () => {
    const openId = openTrackFlyoutId(flyoutState);
    for (const parts of rows.values()) {
      if (parts.kind !== "track") continue;
      const id = parts.node.dataset.track;
      const isOpen = id === openId;
      parts.flyout.hidden = !isOpen;
      parts.flyout.inert = !isOpen;
      parts.flyout.setAttribute("aria-hidden", String(!isOpen));
      parts.disclosure.setAttribute("aria-expanded", String(isOpen));
      parts.disclosure.setAttribute("aria-pressed", String(flyoutState.pinnedId === id));
      parts.node.classList.toggle("controls-open", isOpen);
      if (isOpen) positionFlyout();
    }
  };
  const dispatchFlyout = (type, trackId) => {
    flyoutState = trackFlyoutReducer(flyoutState, { type, trackId });
    syncFlyout();
  };
  const scheduleClose = (trackId) => {
    cancelClose();
    closeTimer = window.setTimeout(() => {
      dispatchFlyout("leave", trackId);
      dispatchFlyout("blur", trackId);
    }, TRACK_FLYOUT_CLOSE_DELAY_MS);
  };
  const dismissFlyoutOnEscape = (event) => {
    if (event.key !== "Escape" || !openTrackFlyoutId(flyoutState)) return;
    event.stopPropagation();
    cancelClose();
    flyoutState = trackFlyoutReducer(flyoutState, { type: "escape" });
    syncFlyout();
  };
  doc.addEventListener("pointerdown", (event) => {
    for (const parts of rows.values())
      if (parts.kind === "bus" && !parts.node.contains(event.target))
        parts.node.classList.remove("controls-open");
  });
  root.addEventListener("keydown", dismissFlyoutOnEscape);
  flyoutLayer.addEventListener("keydown", dismissFlyoutOnEscape);
  // A pinned header (name click, owner 2026-11-19) closes on a click anywhere
  // else or on Escape; a rebuild drops the pins with their nodes.
  const unpinHeaders = (except = null) => {
    let dismissed = false;
    for (const header of root.querySelectorAll(".track-header.pinned"))
      if (header !== except) {
        header.dispatchEvent(new CustomEvent("kuulas:unpin"));
        dismissed = true;
      }
    return dismissed;
  };
  document.addEventListener("pointerdown", (event) => {
    unpinHeaders(
      event.target instanceof Element ? event.target.closest(".track-header.pinned") : null,
    );
  });
  // Capture phase, before the global key dispatcher (document, bubble): Escape
  // that dismisses a pin is consumed, so one press never also clears the clip
  // selection and range marks via goHome (Devin review on #240). A press with
  // no pin passes through untouched.
  document.addEventListener(
    "keydown",
    (event) => {
      if (event.key !== "Escape") return;
      if (event.target instanceof Element && event.target.closest("input, textarea, select"))
        return; // Esc in a field (rename, dials) belongs to the field
      if (unpinHeaders()) {
        // A pinned card can also hold an open controls flyout; the stopped key
        // never reaches dismissFlyoutOnEscape, so dismiss it here too (Devin
        // review on #240).
        if (openTrackFlyoutId(flyoutState)) {
          cancelClose();
          flyoutState = trackFlyoutReducer(flyoutState, { type: "escape" });
          syncFlyout();
        }
        event.stopPropagation();
      }
    },
    true,
  );
  window.addEventListener("resize", positionFlyout);
  window.addEventListener("scroll", positionFlyout, true);

  // Rows follow the lane layout: a bus header above its member tracks.
  function build(state) {
    cancelClose();
    root.replaceChildren();
    flyoutLayer.replaceChildren();
    rows = new Map();
    flyoutState = initialTrackFlyoutState();
    for (const row of layoutFor(state).rows) {
      let parts;
      if (row.kind === "track") {
        parts = buildTrack(state.project.tracks[row.index], state.project);
        // A one-track bus merged into its track (owner, 2026-10-18): the bus
        // badge before the name and a bus fader with the levels.
        if (row.merged) mergeBus(parts, busIndexOf(state.project, row.bus));
      } else if (row.kind === "bus") parts = buildBus(state.project.buses[row.index], row.index);
      // A group gap: plain space, so each bus reads as its own block.
      else parts = { node: el("div", "group-gap", { "aria-hidden": "true" }), kind: "gap" };
      rows.set(row.id, parts);
      root.append(parts.node);
      if (parts.kind === "track") flyoutLayer.append(parts.flyout);
    }
    syncFlyout();
  }

  const busIndexOf = (project, id) => project.buses.findIndex((bus) => bus.id === id);

  function mergeBus(parts, index) {
    const bus = latestProject().buses[index];
    const id = bus.id;
    parts.node.classList.add("merged");
    const badge = el("span", "bus-badge", { title: t("ui.bus.name", { name: bus.name }) });
    badge.textContent = busLetter(index);
    parts.node.querySelector(".th-strip").prepend(badge);
    const label = el("span", "fader-label", { "aria-hidden": "true" });
    label.textContent = t("ui.bus.fader");
    const fader = slider(t("ui.bus.gain"), GAIN);
    fader.wrap.classList.add("bus-fader");
    fader.input.addEventListener("input", () => {
      const value = Number(fader.input.value);
      fader.output.textContent = formatDb(value);
      editor.change({
        op: "set_bus",
        args: { bus_id: id, gain_db: value },
        coalesce: coalesceKey("bus", "gain", id),
        provisional: (p) => patchBus(p, id, { gain_db: value }),
      });
    });
    fader.wrap.querySelector(".slider-caption").textContent = t("ui.bus.fader");
    parts.controls.append(label, fader.wrap);
    parts.busFader = { control: fader, id };
  }

  function buildTrack(track, project) {
    const id = track.id;
    const node = el("section", "track-header");
    node.dataset.track = track.id;
    // The header is a content-sized card over the lane: collapsed it is a drag
    // strip (handle, M, S, recording dot) plus a separate name pill, and the
    // waveform runs beneath; hover, focus or a pinned popover expands the card
    // to the full controls pill.
    const card = el("div", "th-card");
    const strip = el("div", "th-strip");
    // The name is a label, not a tab stop (rename: double-click; Enter on the
    // current track arrives with WP5), which keeps the resting view's controls few.
    const name = el("button", "track-name", {
      type: "button",
      title: t("ui.track.rename"),
      tabindex: "-1",
    });
    // The kind tag is a button: a click cycles speech / music (Alt+Mod+K).
    const tag = el("button", `tag kind-${track.kind}`, { type: "button", tabindex: "-1" });
    paintTag(tag, track.kind);
    // Flag beside the kind tag when the track's kind differs from its bus's role; a click
    // gives it the role (bus-role.js). Shown by update().
    const roleBadge = el("button", "role-badge", { type: "button", tabindex: "-1" });
    roleBadge.textContent = "!";
    roleBadge.hidden = true;
    const channelTag = el("span", "channel-tag");
    const compactSummary = el("span", "track-compact-summary", { "aria-hidden": "true" });
    // Integrated loudness against the target (WP49); filled in by update() from the analysis.
    const loudness = el("span", "loudness-readout");
    loudness.hidden = true;
    const mute = toggle(t("ui.track.mute"), t("ui.track.mute.short"), "mute");
    const solo = toggle(t("ui.track.solo"), t("ui.track.solo.short"), "solo");
    const buttons = el("span", "ms");
    buttons.append(mute, solo);
    const disclosure = el("button", "button icon th-disclosure", {
      type: "button",
      "aria-label": t("ui.track.controls.pin"),
      title: t("ui.track.controls.pin"),
      "aria-expanded": "false",
      "aria-pressed": "false",
      "aria-controls": `track-controls-${id}`,
    });
    const icon = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
    icon.setAttribute("viewBox", "0 0 16 16");
    icon.setAttribute("aria-hidden", "true");
    for (const cx of [3, 8, 13]) {
      const dot = doc.createElementNS("http://www.w3.org/2000/svg", "circle");
      dot.setAttribute("cx", String(cx));
      dot.setAttribute("cy", "8");
      dot.setAttribute("r", "1");
      icon.append(dot);
    }
    disclosure.append(icon);
    // The bus picker is compact: its option text starts with the bus letter,
    // which is what shows in the narrow select (the badge of the group).
    const bus = el("select", "bus-select", { "aria-label": t("ui.track.bus") });
    const none = el("option");
    none.value = "";
    none.textContent = t("ui.bus.option_none");
    bus.append(none);
    project.buses.forEach((item, i) => {
      const option = el("option");
      option.value = item.id;
      option.textContent = t("ui.bus.option", { letter: busLetter(i), name: item.name });
      bus.append(option);
    });
    const newBus = el("option");
    newBus.value = NEW_BUS;
    newBus.textContent = t("ui.bus.option_new");
    bus.append(newBus);
    // A small handle at the left: drag the header up or down to move the track.
    const handle = el("span", "track-handle", { title: t("ui.track.drag"), "aria-hidden": "true" });
    // The state column: current gain and pan, read-only, so the resting strip
    // already says where the track sits (header design C, owner 2026-11-19).
    const stateCol = el("div", "th-state", { "aria-hidden": "true" });
    const stateGain = el("span", "th-state-gain");
    const statePan = el("span", "th-state-pan");
    stateCol.append(stateGain, statePan);
    strip.append(handle, buttons, el("span", "th-rec-dot", { "aria-hidden": "true" }), stateCol);
    // Level and pan sit in the card (they show when it expands); the popover
    // keeps the metadata: kind, role, channels, bus and the loudness readout.
    const controls = el("div", "th-controls");
    const metadata = el("div", "th-flyout-meta");
    metadata.append(tag, roleBadge, channelTag, bus, loudness);
    const flyout = el("section", "track-controls-flyout", {
      id: `track-controls-${id}`,
      "aria-label": t("ui.track.controls.show"),
      "data-track": id,
      hidden: "",
      "aria-hidden": "true",
    });
    flyout.append(metadata);
    const gain = slider(t("ui.track.gain"), GAIN);
    const pan = slider(t("ui.track.pan"), PAN);
    pan.wrap.classList.add("pan");
    // The expanded card (approved flyout treatment, owner 2026-11-20) carries
    // the same actions as the strip at a comfortable size: M, S and the
    // full-label mute. They mirror the strip's toggles, never new actions.
    const bigMute = toggle(t("ui.track.mute"), t("ui.track.mute.short"), "mute");
    const bigSolo = toggle(t("ui.track.solo"), t("ui.track.solo.short"), "solo");
    const bigMuteWide = toggle(t("ui.track.mute"), t("ui.track.mute.wide"), "mute");
    bigMuteWide.classList.add("wide");
    const bigButtons = el("div", "th-ms-big");
    bigButtons.append(bigMute, bigSolo, bigMuteWide);
    controls.append(bigButtons, gain.wrap, pan.wrap);
    // A thin grab zone on the bottom edge: drag to size this lane, double-click to reset it.
    const grip = el("div", "lane-grip", { title: t("ui.track.resize"), "aria-hidden": "true" });
    // Design C (owner, 2026-11-19): the strip is a persistent left column, so
    // nothing under the pointer moves when the card opens; the right column
    // stacks the name, the ".." + summary row and the level/pan controls.
    const row2 = el("div", "th-row2");
    row2.append(disclosure, compactSummary);
    const main = el("div", "th-main");
    main.append(name, row2, controls);
    card.append(strip, main);
    node.append(card, grip);
    // Hover opens the card at once (header redesign, 2026-11-18). Devin's finding (#233)
    // stays fixed without a delay: a press that was already in flight as the
    // card opens lands on the revealed gain slider. So when a pointerdown hits
    // the newly revealed controls and the pointer has not moved since it
    // entered moments ago, the press goes to the control it was actually
    // resting on at entry (Solo stays Solo), never to the slider. The next,
    // deliberate click works on the expanded layout.
    // The hover rule (owner, 2026-11-19): the strip or the name pill opens the
    // card after ~120 ms of intent - never the card's gaps - and leaving the
    // open card starts a ~250 ms grace. The Devin (#233) press forwarding
    // stays: its window now starts when the card really opens.
    let enteredAt = 0;
    let movedSinceEnter = false;
    let entryControl = null;
    let intentTimer = null;
    let graceTimer = null;
    let pinTimer = null;
    let pinned = false;
    const isOpen = () => node.classList.contains("hover-open");
    const cancelIntent = () => {
      if (intentTimer === null) return;
      window.clearTimeout(intentTimer);
      intentTimer = null;
    };
    const cancelGrace = () => {
      if (graceTimer === null) return;
      window.clearTimeout(graceTimer);
      graceTimer = null;
    };
    const openCard = () => {
      cancelIntent();
      enteredAt = Date.now();
      node.classList.add("hover-open");
    };
    const startIntent = (event) => {
      cancelClose();
      cancelGrace();
      if (isOpen() || intentTimer !== null) return;
      movedSinceEnter = false;
      const hovered = document.elementFromPoint(event.clientX, event.clientY);
      entryControl = hovered && node.contains(hovered) ? hovered.closest("button") : null;
      intentTimer = window.setTimeout(openCard, HEADER_OPEN_INTENT_MS);
    };
    const scheduleGrace = () => {
      cancelGrace();
      graceTimer = window.setTimeout(() => {
        graceTimer = null;
        if (!pinned) node.classList.remove("hover-open");
      }, HEADER_CLOSE_GRACE_MS);
    };
    // Only the strip opens the card on hover; the name pill does not (owner,
    // 2026-11-19: the card taking over made the start of the waveform hard to
    // reach). A click on the pill still pins it open.
    strip.addEventListener("pointerenter", startIntent);
    strip.addEventListener("pointerleave", () => {
      if (!isOpen()) cancelIntent();
    });
    card.addEventListener("pointerenter", cancelGrace);
    card.addEventListener("pointerleave", (event) => {
      if (card.contains(event.relatedTarget)) return;
      if (isOpen()) scheduleGrace();
      if (!node.contains(event.relatedTarget)) scheduleClose(id);
    });
    // A name click pins the card open until a click elsewhere or Escape; a
    // rename double-click must not pin, so the pin waits the double-click out.
    name.addEventListener("click", () => {
      if (pinned || pinTimer !== null) return;
      pinTimer = window.setTimeout(() => {
        pinTimer = null;
        pinned = true;
        node.classList.add("pinned");
        cancelIntent();
        cancelGrace();
        openCard();
      }, 200);
    });
    name.addEventListener("dblclick", () => {
      window.clearTimeout(pinTimer);
      pinTimer = null;
    });
    node.addEventListener("kuulas:unpin", () => {
      window.clearTimeout(pinTimer);
      pinTimer = null;
      pinned = false;
      node.classList.remove("pinned");
      node.classList.remove("hover-open");
    });
    node.addEventListener("pointermove", () => {
      movedSinceEnter = true;
    });
    card.addEventListener(
      "pointerdown",
      (event) => {
        if (
          movedSinceEnter ||
          Date.now() - enteredAt >= 300 ||
          !node.classList.contains("hover-open") ||
          node.classList.contains("controls-open") ||
          !event.target.closest(".th-controls")
        )
          return;
        event.preventDefault();
        event.stopPropagation();
        // Forward the press to the control it was aimed at, keeping the
        // modifiers: Shift-click on Solo is non-exclusive (Devin, #233).
        if (entryControl)
          entryControl.dispatchEvent(
            new MouseEvent("click", {
              bubbles: true,
              cancelable: true,
              shiftKey: event.shiftKey,
              ctrlKey: event.ctrlKey,
              altKey: event.altKey,
              metaKey: event.metaKey,
            }),
          );
      },
      true,
    );
    node.addEventListener("focusin", () => cancelClose());
    node.addEventListener("focusout", (event) => {
      if (!node.contains(event.relatedTarget)) scheduleClose(id);
    });
    flyout.addEventListener("pointerenter", () => {
      cancelClose();
      dispatchFlyout("hover", id);
    });
    flyout.addEventListener("pointerleave", (event) => {
      if (!flyout.contains(event.relatedTarget)) scheduleClose(id);
    });
    flyout.addEventListener("focusin", () => {
      cancelClose();
      dispatchFlyout("focus", id);
    });
    flyout.addEventListener("focusout", (event) => {
      if (!flyout.contains(event.relatedTarget)) scheduleClose(id);
    });
    flyout.addEventListener("pointerdown", (event) => event.stopPropagation());
    disclosure.addEventListener("click", (event) => {
      event.stopPropagation();
      cancelClose();
      dispatchFlyout("pin", id);
    });
    disclosure.addEventListener("keydown", (event) => {
      if (event.key !== "Tab" || event.shiftKey || openTrackFlyoutId(flyoutState) !== id) return;
      const firstControl = flyout.querySelector(
        'button:not([disabled]):not([tabindex="-1"]), input:not([disabled]):not([tabindex="-1"]), select:not([disabled]):not([tabindex="-1"])',
      );
      if (!firstControl) return;
      event.preventDefault();
      firstControl.focus();
    });
    grip.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      const startY = event.clientY;
      const startHeight = node.getBoundingClientRect().height;
      grip.setPointerCapture(event.pointerId);
      // Only a real drag sizes the lane: a click or a slip on the 6 px border does nothing.
      let dragging = false;
      const move = (e) => {
        dragging = dragging || dragStarted({ startY, y: e.clientY });
        if (dragging)
          actions.setLaneHeight(id, dragLaneHeight({ startHeight, startY, y: e.clientY }));
      };
      const done = () => {
        grip.removeEventListener("pointermove", move);
        grip.removeEventListener("pointerup", done);
        grip.removeEventListener("pointercancel", done);
      };
      grip.addEventListener("pointermove", move);
      grip.addEventListener("pointerup", done);
      grip.addEventListener("pointercancel", done);
    });
    grip.addEventListener("dblclick", () => actions.setLaneHeight(id, null));
    handle.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      handle.setPointerCapture(event.pointerId);
      node.classList.add("dragging");
      const dragKey = `track-order-${id}-${Date.now()}-${++reorderSerial}`;
      const move = (e) => {
        const index = trackDropIndex(
          latestProject().tracks.map((track) => track.id),
          id,
          otherMidpoints(),
          e.clientY,
        );
        const from = lookupIndex(id);
        if (index === from) return;
        editor.change({
          op: "move_track",
          args: { track_id: id, index },
          coalesce: dragKey,
          provisional: (project) => {
            const order = moveToIndex(
              project.tracks.map((track) => track.id),
              id,
              index,
            );
            const byId = new Map(project.tracks.map((track) => [track.id, track]));
            return { ...project, tracks: order.map((trackId) => byId.get(trackId)) };
          },
        });
      };
      const otherMidpoints = () => {
        const rows = [...node.parentElement.querySelectorAll(".track-header[data-track]")]
          .filter((other) => other !== node)
          .map((other) => {
            const box = other.getBoundingClientRect();
            return { id: other.dataset.track, midpoint: box.top + box.height / 2 };
          });
        // A folded bus hides its members' headers; without a row for it a drop above
        // the bus lands BEHIND the hidden members, so even a stationary click moved
        // the track past them (owner, 2026-11-19). The bus header stands in for both
        // edge members: a drop above it lands before the first, and the below-all
        // fallback lands after the last, never between the hidden members.
        for (const busHeader of node.parentElement.querySelectorAll(
          ".track-header.bus-header[data-bus-id]",
        )) {
          const members = latestProject().tracks.filter(
            (track) => track.bus === busHeader.dataset.busId && track.id !== id,
          );
          if (members.length === 0) continue;
          const box = busHeader.getBoundingClientRect();
          const midpoint = box.top + box.height / 2;
          rows.push({ id: members[0].id, midpoint });
          if (members.length > 1) rows.push({ id: members.at(-1).id, midpoint });
        }
        return rows;
      };
      const done = (e) => {
        handle.removeEventListener("pointermove", move);
        handle.removeEventListener("pointerup", done);
        handle.removeEventListener("pointercancel", done);
        node.classList.remove("dragging");
        delete node.dataset.dropIndex;
        if (e.type === "pointerup") move(e);
        // The capture is over: the DOM can follow the visual order again.
        syncWhenFree(layoutFor(latest));
      };
      handle.addEventListener("pointermove", move);
      handle.addEventListener("pointerup", done);
      handle.addEventListener("pointercancel", done);
    });
    const send = (field, value, patch, key) =>
      editor.change({
        op: "set_track",
        args: { track_id: id, [field]: value },
        coalesce: key ?? null,
        provisional: (p) => patchTrack(p, id, patch ?? { [field]: value }),
      });

    // Pressing the header itself (not its buttons, sliders or name field) makes the track
    // current AND selects it: range operations then act on it alone; Cmd+click adds (WP83).
    // One handler, on press: the header re-lays out once it is current, so a later "click"
    // could be lost and leave the selection on the previous track.
    node.addEventListener("pointerdown", (event) => {
      const inside = event.target.closest?.("button, input, select, textarea, .lane-grip");
      const add = modClick(event, detectPlatform());
      actions.currentTrack(id, { mode: inside ? "follow" : add ? "add" : "select" });
    });
    node.addEventListener("focusin", () => actions.currentTrack(id, { mode: "follow" }));
    node.addEventListener("contextmenu", (event) => actions.contextMenu("track", id, event));
    name.addEventListener("dblclick", () => rename(name, id, "track"));
    tag.addEventListener("click", () => actions.cycleKind(id));
    roleBadge.addEventListener("click", () => actions.matchRole(id));
    const sendMute = () => {
      const now = !lookup(id).mute;
      send("mute", now);
    };
    const sendSolo = (event) => {
      const exclusive = !event.shiftKey;
      editor.change({
        op: "solo",
        args: { track_id: id, exclusive },
        provisional: (p) => patchSolo(p, id, exclusive),
      });
    };
    mute.addEventListener("click", sendMute);
    solo.addEventListener("click", sendSolo);
    bigMute.addEventListener("click", sendMute);
    bigMuteWide.addEventListener("click", sendMute);
    bigSolo.addEventListener("click", sendSolo);
    bus.addEventListener("change", () => {
      if (bus.value !== NEW_BUS) return send("bus", bus.value || null);
      // Create the bus and put this track on it in one step.
      bus.value = lookup(id).bus ?? "";
      addBusForTrack(editor, id, onBusCreated);
    });
    gain.input.addEventListener("input", () => {
      const value = Number(gain.input.value);
      gain.output.textContent = formatDb(value);
      send("gain_db", value, undefined, coalesceKey("track", "gain", id));
    });
    editableReadout(gain, {
      parse: (value) => parseDbText(value, GAIN),
      current: () => lookup(id).gain_db,
      text: (value) => String(Math.round(value * 10) / 10),
      format: formatDb,
      write: (value) => send("gain_db", value, undefined, coalesceKey("track", "gain", id)),
    });
    toggleable(gain, {
      key: coalesceKey("track", "gain", id),
      fallback: 0,
      read: () => lookup(id).gain_db,
      write: (value) => send("gain_db", value, undefined, coalesceKey("track", "gain", id)),
      format: formatDb,
    });
    pan.input.addEventListener("input", () => {
      const value = Number(pan.input.value) / 100;
      pan.output.textContent = panText(value);
      send("pan", value, undefined, coalesceKey("track", "pan", id));
    });
    editableReadout(pan, {
      parse: parsePanText,
      current: () => lookup(id).pan,
      text: panText,
      format: panText,
      write: (value) => send("pan", value, undefined, coalesceKey("track", "pan", id)),
      scale: 100,
    });
    toggleable(pan, {
      key: coalesceKey("track", "pan", id),
      fallback: 0,
      read: () => lookup(id).pan,
      write: (value) => send("pan", value, undefined, coalesceKey("track", "pan", id)),
      format: panText,
      scale: 100,
    });
    return {
      node,
      card,
      name,
      tag,
      roleBadge,
      channelTag,
      loudness,
      mute,
      solo,
      bigMute,
      bigSolo,
      bigMuteWide,
      bus,
      controls,
      metadata,
      flyout,
      disclosure,
      gain,
      pan,
      compactSummary,
      stateGain,
      statePan,
      kind: "track",
    };
  }

  function buildBus(bus, index) {
    const node = el("section", "track-header bus-header");
    // The drag maths reads this: folded members render no headers of their own, so
    // the bus header stands in for the group (owner, 2026-11-19).
    node.dataset.busId = bus.id;
    // A group header, like a folder: the same card as a track, with the bus
    // letter badge and the fold chevron in the strip.
    const card = el("div", "th-card");
    const strip = el("div", "th-strip");
    // The disclosure chevron folds the bus to its header row (a double-click on the
    // header does the same); its name and state are set in update().
    const chevron = el("button", "bus-chevron", { type: "button" });
    const badge = el("span", "bus-badge", { "aria-hidden": "true" });
    badge.textContent = busLetter(index);
    // The name is a label, not a tab stop; like a track name it renames on
    // double-click (the header's own double-click folds the bus instead).
    const name = el("span", "bus-name", { title: t("ui.bus.rename") });
    // Two lines (owner, 2026-10-18: the levels were too small to use on one line):
    // badge, name and M on top, the bus level and pan below, always shown.
    const mute = toggle(t("ui.bus.mute"), t("ui.track.mute.short"), "mute");
    const buttons = el("span", "ms");
    const solo = toggle(t("ui.track.solo"), t("ui.track.solo.short"), "solo");
    buttons.append(mute, solo);
    const controls = el("div", "th-controls");
    const gain = slider(t("ui.bus.gain"), GAIN);
    const pan = slider(t("ui.bus.pan"), PAN);
    const compactSummary = el("span", "bus-compact-summary", { "aria-hidden": "true" });
    pan.wrap.classList.add("pan");
    pan.wrap.classList.add("dial");
    const positionPanValue = () => {
      const lane = node.getBoundingClientRect();
      pan.output.style.left = `${Math.min(lane.right + 8, window.innerWidth - 92)}px`;
      pan.output.style.top = `${Math.max(8, Math.min(pan.wrap.getBoundingClientRect().top, window.innerHeight - 36))}px`;
    };
    pan.wrap.addEventListener("pointerenter", positionPanValue);
    pan.wrap.addEventListener("focusin", positionPanValue);
    pan.wrap.addEventListener("pointermove", positionPanValue);
    const faderLabel = el("span", "fader-label", { "aria-hidden": "true" });
    faderLabel.textContent = t("ui.bus.fader");
    controls.append(faderLabel, gain.wrap, pan.wrap);
    // The bus's role; with an asterisk and a Reapply button while some track differs.
    const roleLabel = el("span", "bus-role");
    roleLabel.hidden = true;
    const reapply = el("button", "bus-reapply", { type: "button", tabindex: "-1" });
    reapply.textContent = t("ui.bus.reapply");
    reapply.hidden = true;
    strip.append(chevron, badge, buttons);
    const row1 = el("div", "th-row1");
    row1.append(strip, name, roleLabel, reapply, compactSummary);
    card.append(row1, controls);
    node.append(card);
    // The track header's way (owner, 2026-11-30: a bus row must not change gain by a stray
    // pointer): only the strip opens the card on hover, after the intent delay; the card
    // closes a grace period after the pointer leaves; the first press right after it opens,
    // with no pointer movement, is swallowed so a mouse that just arrived cannot grab a control.
    let intent = null;
    let grace = null;
    let pin = null;
    let openedAt = 0;
    let movedSinceOpen = false;
    const openCard = () => {
      openedAt = Date.now();
      movedSinceOpen = false;
      node.classList.add("hover-open");
    };
    strip.addEventListener("pointerenter", () => {
      window.clearTimeout(grace);
      if (!node.classList.contains("hover-open"))
        intent = window.setTimeout(openCard, HEADER_OPEN_INTENT_MS);
    });
    strip.addEventListener("pointerleave", () => {
      if (!node.classList.contains("hover-open")) window.clearTimeout(intent);
    });
    card.addEventListener("pointerenter", () => window.clearTimeout(grace));
    card.addEventListener("pointerleave", (event) => {
      if (card.contains(event.relatedTarget)) return;
      window.clearTimeout(intent);
      grace = window.setTimeout(() => node.classList.remove("hover-open"), HEADER_CLOSE_GRACE_MS);
    });
    card.addEventListener("pointermove", () => {
      movedSinceOpen = true;
    });
    card.addEventListener(
      "pointerdown",
      (event) => {
        if (
          movedSinceOpen ||
          Date.now() - openedAt >= BUS_FIRST_PRESS_MS ||
          !node.classList.contains("hover-open") ||
          node.classList.contains("controls-open") ||
          !event.target.closest(".th-controls")
        )
          return;
        event.preventDefault();
        event.stopPropagation();
      },
      true,
    );
    name.addEventListener("click", () => {
      window.clearTimeout(pin);
      pin = window.setTimeout(() => node.classList.toggle("controls-open"), 200);
    });
    name.addEventListener("dblclick", () => window.clearTimeout(pin));
    node.addEventListener("keydown", (event) => {
      if (
        event.key === "Escape" &&
        !event.target.matches("input") &&
        (node.classList.contains("controls-open") || node.classList.contains("hover-open"))
      ) {
        event.stopPropagation();
        node.classList.remove("controls-open", "hover-open");
      }
    });
    const id = bus.id;
    node.addEventListener("pointerdown", () => actions.currentBus(id));
    node.addEventListener("focusin", () => actions.currentBus(id));
    chevron.addEventListener("click", () => actions.toggleBus(id));
    reapply.addEventListener("click", () => actions.reapplyRole(id));
    // Double-click the header itself, not its buttons, sliders or the name being edited.
    name.addEventListener("dblclick", (event) => {
      event.stopPropagation();
      rename(name, id, "bus");
    });
    node.addEventListener("dblclick", (event) => {
      if (!event.target.closest("button, input, select, label, output")) actions.toggleBus(id);
    });
    node.addEventListener("contextmenu", (event) => actions.contextMenu("bus", id, event));
    const send = (field, value, key) =>
      editor.change({
        op: "set_bus",
        args: { bus_id: id, [field]: value },
        coalesce: key,
        provisional: (p) => patchBus(p, id, { [field]: value }),
      });
    mute.addEventListener("click", () => send("mute", !currentBus(id).mute, null));
    solo.addEventListener("click", (event) => {
      for (const edit of busSoloEdits(latest, id, event.shiftKey)) {
        editor.change({ ...edit, provisional: (p) => patchSolo(p, edit.args.track_id, false) });
      }
    });
    gain.input.addEventListener("input", () => {
      const value = Number(gain.input.value);
      gain.output.textContent = formatDb(value);
      send("gain_db", value, coalesceKey("bus", "gain", id));
    });
    pan.input.addEventListener("input", () => {
      const value = Number(pan.input.value) / 100;
      pan.output.textContent = panText(value);
      send("pan", value, coalesceKey("bus", "pan", id));
    });
    editableReadout(gain, {
      parse: (value) => parseDbText(value, GAIN),
      current: () => currentBus(id).gain_db,
      text: (value) => String(Math.round(value * 10) / 10),
      format: formatDb,
      write: (value) => send("gain_db", value, coalesceKey("bus", "gain", id)),
    });
    toggleable(gain, {
      key: coalesceKey("bus", "gain", id),
      fallback: 0,
      read: () => currentBus(id).gain_db,
      write: (value) => send("gain_db", value, coalesceKey("bus", "gain", id)),
      format: formatDb,
    });
    editableReadout(pan, {
      parse: parsePanText,
      current: () => currentBus(id).pan,
      text: panText,
      format: panText,
      write: (value) => send("pan", value, coalesceKey("bus", "pan", id)),
      scale: 100,
    });
    toggleable(pan, {
      key: coalesceKey("bus", "pan", id),
      fallback: 0,
      read: () => currentBus(id).pan,
      write: (value) => send("pan", value, coalesceKey("bus", "pan", id)),
      format: panText,
      scale: 100,
    });
    return {
      node,
      card,
      name,
      roleLabel,
      reapply,
      mute,
      solo,
      gain,
      pan,
      chevron,
      compactSummary,
      kind: "bus",
    };
  }

  // The latest project, for handlers that need a value that may have changed.
  let latest = null;
  // While the recorder runs, the current track's strip carries the red dot.
  let recordingActive = false;
  const latestProject = () => latest.project;
  const lookup = (id) => latest.project.tracks.find((track) => track.id === id);
  const lookupIndex = (id) => latest.project.tracks.findIndex((track) => track.id === id);
  const currentBus = (id) => latest.project.buses.find((bus) => bus.id === id);

  function rename(anchor, id, kind) {
    const forBus = kind === "bus";
    const current = () => (forBus ? currentBus(id).name : lookup(id).name);
    const input = el("input", "track-rename", {
      type: "text",
      "aria-label": t(forBus ? "ui.bus.name_field" : "ui.track.name"),
    });
    input.value = current();
    const box = anchor.getBoundingClientRect();
    input.style.width = `${box.width}px`;
    input.style.height = `${box.height}px`;
    anchor.replaceWith(input);
    input.focus();
    input.select();
    let done = false;
    const finish = (commit) => {
      if (done) return;
      done = true;
      const value = renamedName(input.value, current());
      input.replaceWith(anchor);
      if (commit && value) {
        editor.change({
          op: forBus ? "set_bus" : "set_track",
          args: forBus ? { bus_id: id, name: value } : { track_id: id, name: value },
          provisional: (p) =>
            forBus ? patchBus(p, id, { name: value }) : patchTrack(p, id, { name: value }),
        });
      }
    };
    input.addEventListener("keydown", (event) => {
      if (event.isComposing || event.keyCode === 229) return;
      if (event.key === "Enter") finish(true);
      else if (event.key === "Escape") {
        event.stopPropagation();
        finish(false);
      }
    });
    input.addEventListener("blur", () => finish(true));
  }

  function setSlider(control, value, text) {
    if (document.activeElement !== control.input && control.input.value !== String(value)) {
      control.input.value = value;
    }
    if (!control.output.querySelector(".readout-edit")) control.output.textContent = text;
    control.input.setAttribute("aria-valuetext", text);
  }

  // CSS `order` carries the visual order during a drag (it keeps the captured
  // handle attached), but Tab and screen-reader order follow the DOM: once no
  // drag holds a pointer, the DOM must match the project order (owner,
  // 2026-11-19). Appending existing nodes reorders them without detaching.
  const syncDomOrder = (layout) => {
    const wanted = layout.rows.map((row) => rows.get(row.id)?.node).filter(Boolean);
    const current = [...root.children];
    // A routine update (level paints, focus changes) leaves the order alone:
    // re-appending anyway would churn the DOM and interrupt active controls.
    if (wanted.length === current.length && wanted.every((node, i) => node === current[i])) return;
    for (const node of wanted) root.append(node);
  };
  // Pointers held anywhere in the headers (a dial drag, a lane resize) defer the
  // sync: re-appending rows would release their capture.
  let heldPointers = 0;
  let domSyncPending = false;
  const syncWhenFree = (layout) => {
    if (heldPointers > 0) {
      domSyncPending = true;
      return;
    }
    syncDomOrder(layout);
  };
  root.addEventListener(
    "pointerdown",
    () => {
      heldPointers += 1;
    },
    true,
  );
  const released = () => {
    heldPointers = Math.max(0, heldPointers - 1);
    if (heldPointers === 0 && domSyncPending) {
      domSyncPending = false;
      if (latest?.project) syncDomOrder(layoutFor(latest));
    }
  };
  // Releases land anywhere, not only inside the headers: a click on a plain control
  // holds no pointer capture, so a release past the sidebar edge never reaches a
  // root-level listener and the tally would freeze the DOM order (Devin Review,
  // 2026-11-19). The tally stays clamped at zero for presses that began elsewhere.
  window.addEventListener("pointerup", released, true);
  window.addEventListener("pointercancel", released, true);

  function update(state) {
    latest = state;
    if (!state.project) {
      root.replaceChildren();
      signature = "";
      return;
    }
    const next = JSON.stringify([
      // Reordering must not rebuild the controls holding pointer capture.
      state.project.tracks
        .map((track) => [track.id, track.kind, track.bus ?? ""])
        .sort((a, b) => a[0].localeCompare(b[0])),
      state.project.buses.map((bus) => [bus.id, bus.name]),
      [...(state.collapsedBuses ?? [])],
      document.documentElement.lang,
    ]);
    if (next !== signature) {
      signature = next;
      build(state);
    }
    const layout = layoutFor(state);
    // Gap ids depend on layout positions. Reconcile only those spacers when
    // groups move, never detach a track with an active captured pointer.
    const gapIds = new Set(layout.rows.filter((row) => row.kind === "gap").map((row) => row.id));
    for (const [id, parts] of rows) {
      if (parts.kind === "gap" && !gapIds.has(id)) {
        parts.node.remove();
        rows.delete(id);
      }
    }
    for (const id of gapIds) {
      if (!rows.has(id)) {
        const node = el("div", "group-gap", { "aria-hidden": "true" });
        rows.set(id, { node, kind: "gap" });
        root.append(node);
      }
    }
    const hues = trackHues(state.project);
    const busHue = busHues(state.project);
    const dimmed = inactiveTracks(state);
    for (const [order, row] of layout.rows.entries()) {
      const parts = rows.get(row.id);
      if (!parts) continue;
      // CSS ordering leaves the handle attached, unlike remove/insertBefore,
      // which releases native pointer capture during the drag.
      parts.node.style.order = String(order);
      parts.node.style.height = `${row.height}px`;
      parts.node.classList.toggle("micro-controls", row.height < 32);
      parts.node.classList.toggle("short-header", row.height < 120);
      if (parts.kind === "gap") continue;
      parts.node.classList.toggle("group-end", Boolean(row.last));
      // The bus spine runs from the bus header down through its members.
      const group = row.bus ? busHue.get(row.bus) : null;
      parts.node.toggleAttribute("data-bus", Boolean(group));
      if (group) {
        parts.node.style.setProperty("--bus-spine", `var(--bus-${group}-spine)`);
        parts.node.style.setProperty("--bus-band", `var(--bus-${group}-band)`);
        parts.node.style.setProperty("--bus-text", `var(--bus-${group}-text)`);
      }
      parts.node.classList.toggle(
        "compact",
        row.height <= COMPACT_BELOW_PX && row.kind === "track",
      );
      parts.node.classList.toggle("strip", row.height < STRIP_BELOW_PX && row.kind === "track");
      parts.node.classList.toggle(
        "name-top",
        row.height >= NAME_TOP_FROM_PX && row.kind === "track",
      );
      if (parts.kind === "track") {
        const track = state.project.tracks[row.index];
        parts.node.classList.toggle("current", state.focusTrack === track.id);
        parts.node.classList.toggle("scope-dim", dimmed.has(track.id));
        const hue = hues.get(track.id);
        parts.node.style.setProperty(
          "--track-colour",
          `var(--track-${hue === MUSIC_HUE ? "music" : hue}-edge)`,
        );
        if (parts.name.isConnected) fitName(parts.name, track.name);
        parts.node.classList.toggle("recording", recordingActive && state.focusTrack === track.id);
        // Clip labels start right of the collapsed header (strip + name pill),
        // so the overlay never covers a clip's name. The painter works in canvas
        // coordinates; the header overlay includes the control gutter, so the
        // measured reach comes down by the gutter's width (owner, 2026-11-19).
        const gutter =
          parseFloat(
            getComputedStyle(document.documentElement).getPropertyValue("--track-gutter-w"),
          ) || 0;
        // Measured with bounding rectangles in one coordinate system: the
        // flyout's positioned .th-main became the name pill's offsetParent, so
        // offsetLeft no longer reaches from the card (Devin review on #261).
        const nameReach =
          parts.name.getBoundingClientRect().right - parts.card.getBoundingClientRect().left;
        setLaneInset(
          track.id,
          Math.max(0, Math.round(parts.card.offsetLeft + nameReach + 8) - gutter),
        );
        if (!parts.tag.classList.contains(`kind-${track.kind}`)) paintTag(parts.tag, track.kind);
        const differs = roleDiffers(state.project, track);
        parts.roleBadge.hidden = !differs;
        if (differs) {
          const role = kindLabel(state.project.buses.find((item) => item.id === track.bus).kind);
          const text = t("ui.track.role_differs", { role });
          parts.roleBadge.title = text;
          parts.roleBadge.setAttribute("aria-label", text);
        }
        const channels = monoTag(track, state.project);
        parts.channelTag.hidden = channels === null;
        parts.channelTag.textContent = channels ? t(`ui.track.tag.${channels}`) : "";
        parts.compactSummary.textContent = [
          channels ? t(`ui.track.tag.${channels}`) : "",
          formatDb(track.gain_db),
          panText(track.pan),
        ]
          .filter(Boolean)
          .join(" · ");
        parts.stateGain.textContent = formatNumber(track.gain_db, { digits: 1 });
        parts.statePan.textContent = panText(track.pan);
        paintLoudness(parts.loudness, trackReadout(state.loudness, track.id));
        parts.loudness.hidden = false;
        parts.loudness.textContent = contextualReadout(state.loudness, track.id, formatNumber, t);
        parts.loudness.title = t("ui.loudness.integrated_hint");
        parts.mute.setAttribute("aria-pressed", String(track.mute));
        parts.solo.setAttribute("aria-pressed", String(track.solo));
        parts.bigMute.setAttribute("aria-pressed", String(track.mute));
        parts.bigMuteWide.setAttribute("aria-pressed", String(track.mute));
        parts.bigSolo.setAttribute("aria-pressed", String(track.solo));
        if (document.activeElement !== parts.bus) parts.bus.value = track.bus ?? "";
        parts.pan.wrap.classList.add("dial");
        setSlider(parts.gain, track.gain_db, formatDb(track.gain_db));
        setSlider(parts.pan, Math.round(track.pan * 100), panText(track.pan));
        parts.gain.paintDial();
        parts.pan.paintDial();
        if (parts.busFader) {
          const bus = state.project.buses.find((item) => item.id === parts.busFader.id);
          if (bus) setSlider(parts.busFader.control, bus.gain_db, formatDb(bus.gain_db));
        }
      } else {
        const bus = state.project.buses.find((item) => item.id === row.id);
        parts.name.textContent = bus.name;
        parts.node.title = t("ui.bus.name", { name: bus.name });
        parts.node.classList.toggle("no-members", row.members === 0);
        parts.node.classList.toggle("collapsed", Boolean(row.collapsed));
        // Even a single member has its own bus row and can be folded.
        parts.chevron.hidden = row.members === 0;
        parts.chevron.setAttribute("aria-expanded", String(!row.collapsed));
        const verb = t(row.collapsed ? "cmd.bus.expand" : "cmd.bus.collapse");
        parts.chevron.setAttribute("aria-label", verb);
        parts.chevron.title = verb;
        parts.chevron.textContent = row.collapsed ? "\u25B8" : "\u25BE";
        const status = busRoleStatus(state.project, bus.id);
        parts.roleLabel.hidden = status.role === null;
        parts.reapply.hidden = status.differ === 0;
        if (status.role !== null) {
          const mark = status.differ > 0 ? " *" : "";
          parts.roleLabel.textContent = `${kindLabel(status.role)}${mark}`;
          parts.roleLabel.title =
            status.differ > 0
              ? t("ui.bus.role_partial", { differ: status.differ, total: status.total })
              : t("ui.bus.role", { role: kindLabel(status.role) });
        }
        parts.mute.setAttribute("aria-pressed", String(bus.mute));
        const members = state.project.tracks.filter((track) => track.bus === bus.id);
        parts.solo.disabled = members.length === 0;
        parts.solo.setAttribute(
          "aria-pressed",
          String(members.length > 0 && members.every((track) => track.solo)),
        );
        parts.compactSummary.textContent = `${formatDb(bus.gain_db)} · ${panText(bus.pan)}`;
        setSlider(parts.gain, bus.gain_db, formatDb(bus.gain_db));
        setSlider(parts.pan, Math.round(bus.pan * 100), panText(bus.pan));
        parts.pan.paintDial();
      }
    }
    // Keyboard moves, undo and other external reorders land here with no drag
    // holding a pointer: the DOM follows the project order, so Tab stops match
    // what is on screen. A held pointer defers this (the capture would break)
    // and the release resyncs.
    syncWhenFree(layout);
  }

  function setRecording(active) {
    recordingActive = active;
    if (!latest) return;
    for (const parts of rows.values()) {
      if (parts.kind === "track")
        parts.node.classList.toggle(
          "recording",
          active && latest.focusTrack === parts.node.dataset.track,
        );
    }
  }

  return { update, setRecording };
}
