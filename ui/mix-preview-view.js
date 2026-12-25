// The Preview mix bar over the lanes: which stretch, Edit | Mix, and what can be done now. It is no
// dialog: the edit stays open under it. What it shows is mix-preview-model.js; the markup is in
// index.html (#mix-bar).

import { barView } from "./mix-preview-model.js";

/** `preview` is createMixPreview's answer. Returns { update(state) }. */
export function createMixPreviewView({ t, rate, preview, doc = document }) {
  const $ = (id) => doc.getElementById(`mix-bar-${id}`);
  const bar = doc.getElementById("mix-bar");
  // A click leaves the focus where it was, so Space still plays and stops.
  bar.addEventListener("mousedown", (event) => event.preventDefault());
  $("edit").addEventListener("click", () => void preview.choose(false));
  $("mix").addEventListener("click", () => void preview.choose(true));
  $("again").addEventListener("click", () => void preview.again());
  $("cancel").addEventListener("click", () => void preview.close());
  $("close").addEventListener("click", () => void preview.close());

  return {
    update(state) {
      const shown = barView(state.previewBar, state.mixPreview, rate(), t);
      bar.hidden = shown === null;
      if (!shown) return;
      bar.title = shown.title;
      bar.dataset.state = shown.state;
      // A screen reader hears what the bar has come to, not every per cent on the way.
      $("says").setAttribute("aria-live", shown.state === "mixing" ? "off" : "polite");
      $("text").textContent = shown.text;
      $("note").textContent = shown.note;
      $("note").hidden = shown.note === "";
      $("sides").hidden = shown.state !== "ready";
      $("edit").setAttribute("aria-pressed", String(!shown.mixed));
      $("mix").setAttribute("aria-pressed", String(shown.mixed));
      $("again").hidden = shown.state !== "stale";
      $("cancel").hidden = shown.state !== "mixing";
      $("close").hidden = shown.state === "mixing";
    },
  };
}
