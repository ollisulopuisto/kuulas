// Coming back to the window (owner, 2026-12-16): WebKit may drop the contents of the
// waveform worker's OffscreenCanvas while the window is hidden or covered by another app.
// The timeline skips a draw whose job has not changed, so the lanes stayed empty until a zoom
// changed the job. This calls `repaint` whenever the window may have been away: it gains
// focus, is shown again from the page cache, or its document becomes visible.

/** Listen for the window coming back; -> a function that stops listening. */
export function onWindowReturn(win, doc, repaint) {
  const visible = () => {
    if (doc.visibilityState === "visible") repaint();
  };
  win.addEventListener("focus", repaint);
  win.addEventListener("pageshow", repaint);
  doc.addEventListener("visibilitychange", visible);
  return () => {
    win.removeEventListener("focus", repaint);
    win.removeEventListener("pageshow", repaint);
    doc.removeEventListener("visibilitychange", visible);
  };
}
