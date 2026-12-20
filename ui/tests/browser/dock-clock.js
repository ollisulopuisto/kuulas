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
document.getElementById("result").textContent = JSON.stringify(out);
