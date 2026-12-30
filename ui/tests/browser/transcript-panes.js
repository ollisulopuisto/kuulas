// The transcript dock with two recordings: what scrolls with what, at the dock size in the
// address (?width=&height=), with the words there (?words=1) or not made yet.
import { setLanguage } from "../../i18n.js";
import { createTranscript } from "../../transcript.js";

const asked = new URLSearchParams(location.search);
const root = document.getElementById("panel-transcript");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** The elements that scroll `node` up and down, up to and including the dock. */
function scrollersOf(node) {
  const found = [];
  for (let at = node.parentElement; at && root.contains(at); at = at.parentElement) {
    if (["auto", "scroll"].includes(getComputedStyle(at).overflowY)) found.push(at);
  }
  return found;
}

/** Is all of `node` inside the dock and inside everything that scrolls it? */
function inView(node) {
  const box = node.getBoundingClientRect();
  return [root, ...scrollersOf(node)].every((frame) => {
    const edge = frame.getBoundingClientRect();
    return box.height > 0 && box.top >= edge.top - 1 && box.bottom <= edge.bottom + 1;
  });
}

try {
  await setLanguage("en");
  root.style.width = `${asked.get("width")}px`;
  root.style.height = `${asked.get("height")}px`;

  const words = [];
  for (let i = 0; asked.get("words") && i < 400; i += 1) {
    words.push({ s: i * 120_000, e: i * 120_000 + 20_000, w: `word${i} `, track: "t1" });
  }
  const media = ["m1", "m2"].map((id) => ({ id, name: `${id}-recording-2026-02-24.wav` }));
  let state = {
    project: {
      rate: 48_000,
      media,
      tracks: media.map(({ id }, i) => ({
        id: `t${i + 1}`,
        name: id,
        kind: "speech",
        clips: [{ id: `c${i}`, media: id }],
      })),
      placeholders: [],
    },
    head: "h1",
    wordsHead: "h1",
    words,
    transcribed: words.length > 0 ? ["m1", "m2"] : [],
    transcriptInfo: {},
    people: {},
    playing: true,
    playhead: 0,
    transcriptSelection: { cursor: -1, anchor: null },
    cutPreview: null,
    pauseBreak: "1s",
    focusMode: null,
    focusHideOthers: false,
  };
  const transcript = createTranscript({
    root,
    getState: () => state,
    setState: (patch) => {
      state = { ...state, ...patch };
    },
    api: {
      getWords: async () => ({ words, transcribed: state.transcribed, people: {} }),
      getJobs: async () => ({ jobs: [] }),
    },
    actions: { showError: (error) => console.error(error) },
  });
  transcript.update(state, null);
  await wait(100);

  const start = root.querySelector('[data-act="transcribe-all"], [data-act="transcribe-missing"]');
  const word = root.querySelector(".tx-text .w");
  const follow = root.querySelector(".tx-follow");
  const controls = [...root.querySelectorAll("button, input")].filter(
    (node) => !node.closest(".tx-list, .tx-pop") && node.getClientRects().length > 0,
  );
  const result = {
    controls: controls.length,
    startInView: inView(start),
    startWidth: start.getBoundingClientRect().width,
  };
  if (word) {
    const textScrollers = scrollersOf(word);
    result.textScrollers = textScrollers.length;
    result.movedWithText = controls
      .filter((node) => scrollersOf(node).some((frame) => textScrollers.includes(frame)))
      .map((node) => node.className || node.value);

    const text = textScrollers[0];
    const settings = scrollersOf(start)[0];
    result.textHeight = text.clientHeight;
    result.textWidth = text.clientWidth;
    result.wordInView = inView(word);
    const before = start.getBoundingClientRect().top;
    // The keyboard is on the dock, so the dock itself has to page the text.
    root.focus();
    root.dispatchEvent(new KeyboardEvent("keydown", { key: "PageDown", bubbles: true }));
    await wait(50);
    result.paged = text.scrollTop;
    text.scrollTop = text.scrollHeight;
    await wait(50);
    result.startMoved = start.getBoundingClientRect().top - before;
    follow.click();
    await wait(50);
    const place = text.scrollTop;
    settings.dispatchEvent(new WheelEvent("wheel", { deltaY: 100, bubbles: true }));
    settings.scrollTop = settings.scrollHeight;
    await wait(50);
    result.textMoved = text.scrollTop - place;
    result.stillFollows = follow.getAttribute("aria-pressed");
    const last = [...root.querySelectorAll(".tx-engine, .tx-run-file")].at(-1);
    last.scrollIntoView({ block: "nearest" });
    result.lastSettingReached = inView(last);
  }
  document.getElementById("result").textContent = JSON.stringify(result);
} catch (error) {
  document.getElementById("result").textContent = JSON.stringify({
    harnessError: error.stack || String(error),
  });
}
