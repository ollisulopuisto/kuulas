import { setLanguage } from "../../i18n.js";
import { createTranscript } from "../../transcript.js";

try {
  await setLanguage("en");

  const words = [];
  for (let i = 0; i < 400; i += 1) {
    words.push({
      s: i * 120_000,
      e: i * 120_000 + 20_000,
      w: `word${i}`,
      track: "t1",
    });
  }

  let state = {
    project: {
      rate: 48_000,
      media: [],
      tracks: [{ id: "t1", name: "Host", kind: "speech", clips: [] }],
      placeholders: [],
    },
    head: "h1",
    wordsHead: "h1",
    words,
    transcribed: [],
    people: {},
    playing: true,
    playhead: 0,
    transcriptSelection: { cursor: -1, anchor: null },
    cutPreview: null,
    pauseBreak: "1s",
    focusMode: null,
    focusHideOthers: false,
  };

  const root = document.getElementById("panel-transcript");
  const transcript = createTranscript({
    root,
    getState: () => state,
    setState: (patch) => {
      state = { ...state, ...patch };
    },
    api: {
      getWords: async () => ({ words, head: "h1", transcribed: [], people: {} }),
      getTranscriptionJobs: async () => ({ jobs: [] }),
    },
    actions: {},
  });

  transcript.update(state, null);
  await new Promise((r) => setTimeout(r, 100));
  // Owner 2026-12-17: "follow transcript button should be visible at all times".
  const early = root.querySelector(".tx-follow");
  const visibleAtStart = !early.hidden && early.getBoundingClientRect().width > 0;
  const pressedAtStart = early.getAttribute("aria-pressed");
  const inHeading = Boolean(early.closest(".tx-heading"));

  const text = root.querySelector(".tx-scroll");
  // Simulate manual scroll down to the bottom while playing at word 0.
  text.scrollTop = text.scrollHeight - text.clientHeight;
  text.dispatchEvent(new Event("scroll"));
  await new Promise((r) => setTimeout(r, 100));

  const button = root.querySelector(".tx-follow");
  const buttonHiddenBefore = button.hidden;
  const pressedAfterScroll = button.getAttribute("aria-pressed");
  const box = button.getBoundingClientRect();
  const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
  const scrollBeforeClick = text.scrollTop;
  button.click();
  await new Promise((r) => setTimeout(r, 100));

  document.getElementById("result").textContent = JSON.stringify({
    scrollHeight: text.scrollHeight,
    clientHeight: text.clientHeight,
    buttonHiddenBefore,
    buttonBox: { top: box.top, left: box.left, width: box.width, height: box.height },
    hitIsButton: hit === button || button.contains(hit),
    hitTag: hit?.tagName,
    hitClass: hit?.className,
    scrollBeforeClick,
    scrollAfterClick: text.scrollTop,
    visibleAtStart,
    pressedAtStart,
    inHeading,
    pressedAfterScroll,
    pressedAfterClick: button.getAttribute("aria-pressed"),
    finnish: await setLanguage("fi").then(() => button.textContent),
  });
} catch (error) {
  document.getElementById("result").textContent = JSON.stringify({
    error: error.stack || String(error),
  });
}
