// The window's grid with the transcript hidden, with and without the side panel.
const editor = document.querySelector(".editor");
const box = (name) => {
  const { top, bottom, height } = document.querySelector(name).getBoundingClientRect();
  return { top: Math.round(top), bottom: Math.round(bottom), height: Math.round(height) };
};
const measure = () => ({
  room: { top: box(".toolbar").bottom, bottom: box(".statusbar").top },
  timeline: box(".tl-column"),
  heads: box(".heads"),
  sidebar: box(".sidebar"),
  clock: box(".tx-numbers"),
});
const shown = measure();
editor.dataset.sidebar = "hidden";
const hidden = measure();
document.querySelector("#result").textContent = JSON.stringify({ shown, hidden });
