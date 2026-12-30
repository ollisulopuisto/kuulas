// The playhead clock in the dock's left column (owner, 2026-10-19) must show whole: the
// minute and the hour forms, at the window widths a laptop and a desktop give.
const clock = document.getElementById("timecode");
const seen = (text, hour) => {
  clock.textContent = text;
  clock.classList.toggle("hour", hour);
  const style = getComputedStyle(clock);
  return {
    visible: style.visibility === "visible" && clock.getClientRects().length > 0,
    clipped: clock.scrollWidth > clock.clientWidth,
    width: clock.clientWidth,
  };
};
const out = { minute: seen("59:51,908", false), hour: seen("1:02:19,065", true) };
// The first speaker name is right under the clock: nothing of the numbers may lie over it.
const name = document.querySelector(".tx-speaker b");
const at = name.getBoundingClientRect();
out.overName = document.elementFromPoint(at.left + 4, at.top + at.height / 2)?.className ?? "";
out.numbersFill = getComputedStyle(document.querySelector(".tx-numbers")).backgroundColor;
document.getElementById("result").textContent = JSON.stringify(out);
