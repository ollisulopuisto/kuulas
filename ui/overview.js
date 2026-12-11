// The overview strip above the timeline: the whole edit in miniature, with a
// box for the visible part. Click or drag to move the box.

import { backingSize } from "./canvas-size.js";
import { formatClock } from "./i18n.js";
import { siblingsOf } from "./labels.js";
import {
  audibleSegments,
  overviewCandidateTicks,
  overviewMarks,
  overviewRuns,
} from "./overview-segments.js";
import { trackHues } from "./paint.js";
import { readTheme } from "./theme.js";
import { overviewScroll, overviewSelectionRect, viewEnd } from "./view.js";

// The strip is a map, not a waveform: blocks at reduced strength so the
// visible-part box (accent) is the strongest thing in it. A track's bar is drawn only
// where that track sounds; every silent stretch is a gap, whatever the reason.
const OVERVIEW_ALPHA = 0.6;
const OVERVIEW_LABEL_PX = 10;

/**
 * One extent for the overview map and its pointer navigation. The timeline goes on past the
 * last clip, so with `timelineWidth` the map also reaches the right edge of what is on screen:
 * scrolled out into empty time, the visible-part box stays on the map.
 */
export function overviewEnd(state, liveEnd = 0, timelineWidth = 0) {
  const end = viewEnd(state.project, liveEnd, state);
  if (!(timelineWidth > 0) || !Number.isFinite(state.scroll) || !Number.isFinite(state.zoom))
    return end;
  return Math.max(end, state.scroll + timelineWidth * state.zoom);
}

export function createOverview({
  canvas,
  getState,
  getTimelineWidth,
  getLiveEnd = () => 0,
  actions,
}) {
  const context = canvas.getContext("2d");
  let queued = false;
  let theme = readTheme();
  let dragging = false;
  let dragTotal = null;

  const observer = new ResizeObserver(() => {
    const rect = canvas.getBoundingClientRect();
    const backing = backingSize(rect.width, rect.height, devicePixelRatio || 1);
    canvas.width = backing.width;
    canvas.height = backing.height;
    theme = readTheme();
    redraw();
  });
  observer.observe(canvas);

  function redraw() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      draw();
    });
  }

  function draw() {
    const state = getState();
    const ratio = canvas.width / Math.max(1, canvas.clientWidth);
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    if (!state.project) return;
    const liveEnd = getLiveEnd();
    const total = overviewEnd(state, liveEnd, getTimelineWidth());
    if (total === 0) return;
    const tracks = state.project.tracks;
    const plotTop = OVERVIEW_LABEL_PX + 6;
    const rowHeight = Math.max(1, (height - plotTop - 2) / Math.max(1, tracks.length));
    const hues = trackHues(state.project);
    tracks.forEach((track, index) => {
      const colours = theme.palette[(hues.get(track.id) ?? 0) % theme.palette.length];
      context.fillStyle = colours.wave;
      context.globalAlpha = OVERVIEW_ALPHA;
      const runs = overviewRuns(
        audibleSegments(track, state.silencePreview?.get?.(track.id)),
        total,
        width,
      );
      for (let i = 0; i < runs.length; i += 2) {
        context.fillRect(
          runs[i],
          plotTop + index * rowHeight,
          runs[i + 1] - runs[i],
          Math.max(1, rowHeight - 1),
        );
      }
    });
    context.globalAlpha = 0.9;
    context.fillStyle = theme.candidate;
    for (const tick of overviewCandidateTicks(state.candidates, total, width)) {
      context.fillRect(tick.x, plotTop, 1.5, Math.max(1, height - plotTop - 2));
    }
    context.globalAlpha = 1;
    // Clips of the selected clip's recording, wherever they are in the edit.
    const siblings = siblingsOf(state.project, state.selection);
    if (siblings.size > 0) {
      context.fillStyle = theme.sibling;
      for (const track of tracks) {
        for (const clip of track.clips) {
          if (siblings.has(clip.id)) context.fillRect((clip.start / total) * width, plotTop, 2, 4);
        }
      }
    }
    const box = overviewSelectionRect({
      total,
      scroll: state.scroll,
      zoom: state.zoom,
      width: getTimelineWidth(),
      strip: width,
      top: plotTop,
      height,
    });
    context.fillStyle = theme.range;
    context.fillRect(box.x, box.y, box.w, box.h);
    context.strokeStyle = theme.accent;
    context.lineWidth = 1.5;
    context.strokeRect(
      box.x + 0.75,
      box.y + 0.75,
      Math.max(1, box.w - 1.5),
      Math.max(1, box.h - 1.5),
    );
    // Keep overview times above the map, clear of the timeline ruler below.
    context.fillStyle = theme.rulerText;
    context.font = `${OVERVIEW_LABEL_PX}px system-ui, sans-serif`;
    context.textBaseline = "top";
    for (const mark of overviewMarks(total, width, state.project.rate, formatClock)) {
      context.fillRect(mark.x, 2, 1, 4);
      const labelX = Math.min(mark.x + 3, width - context.measureText(mark.label).width - 3);
      context.fillText(mark.label, Math.max(3, labelX), 2);
    }
    context.fillStyle = theme.playhead;
    context.fillRect(Math.round((state.playhead / total) * width), 0, 1, height);
  }

  function moveTo(event) {
    const state = getState();
    if (!state.project) return;
    const rect = canvas.getBoundingClientRect();
    // Fixed for the whole drag: the map grows with the view, and a total that moved under the
    // pointer would make the box run away from it.
    dragTotal ??= overviewEnd(state, getLiveEnd(), getTimelineWidth());
    const scroll = overviewScroll({
      total: dragTotal,
      zoom: state.zoom,
      width: getTimelineWidth(),
      strip: rect.width,
      x: event.clientX - rect.left,
    });
    actions.scrollTo(Math.round(scroll));
  }

  canvas.addEventListener("pointerdown", (event) => {
    dragging = true;
    canvas.setPointerCapture(event.pointerId);
    moveTo(event);
  });
  canvas.addEventListener("pointermove", (event) => {
    if (dragging) moveTo(event);
  });
  const release = () => {
    dragging = false;
    dragTotal = null;
  };
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);

  return {
    redraw,
    refreshTheme: () => {
      theme = readTheme();
      redraw();
    },
  };
}
