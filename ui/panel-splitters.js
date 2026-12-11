// The two handles that resize the panels by dragging (panel-sizes.js has the rules): one on the
// line between the timeline and the transcript, one on the side panel's left edge. They sit on
// the editor, not inside the panels, so a panel's own scrolling never moves them; they follow
// the panels with a ResizeObserver. A double-click puts the default size back.

import { clampDockHeight, clampSidebarWidth } from "./panel-sizes.js";

export function createPanelSplitters({ editor, timeline, dock, sidebar, t, onDock, onSidebar }) {
  const handle = (kind, orientation) => {
    const el = document.createElement("div");
    el.className = `panel-split panel-split-${kind}`;
    el.setAttribute("role", "separator");
    el.setAttribute("aria-orientation", orientation);
    editor.append(el);
    return el;
  };
  const dockHandle = handle("dock", "horizontal");
  const sideHandle = handle("side", "vertical");

  function place() {
    const box = editor.getBoundingClientRect();
    const d = dock.getBoundingClientRect();
    const s = sidebar.getBoundingClientRect();
    // The dock handle only where the dock is under the timeline (the wide layout).
    const below = d.height > 0 && d.top >= timeline.getBoundingClientRect().bottom - 2;
    dockHandle.hidden = !below;
    if (below) {
      dockHandle.style.top = `${d.top - box.top - 3}px`;
      dockHandle.style.left = `${d.left - box.left}px`;
      dockHandle.style.width = `${d.width}px`;
    }
    sideHandle.hidden = s.width === 0;
    if (s.width > 0) {
      sideHandle.style.left = `${s.left - box.left - 3}px`;
      sideHandle.style.top = `${s.top - box.top}px`;
      sideHandle.style.height = `${s.height}px`;
    }
  }

  function drag(el, onMove) {
    el.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      const start = { x: event.clientX, y: event.clientY };
      const before = {
        dock: dock.getBoundingClientRect().height,
        room: timeline.getBoundingClientRect().height + dock.getBoundingClientRect().height,
        side: sidebar.getBoundingClientRect().width,
        width: editor.getBoundingClientRect().width,
      };
      editor.classList.add("panel-resizing");
      try {
        el.setPointerCapture(event.pointerId);
      } catch {
        // Synthetic events: the drag works while the pointer stays on the handle.
      }
      const move = (e) => onMove(e, start, before);
      const up = () => {
        el.removeEventListener("pointermove", move);
        el.removeEventListener("pointerup", up);
        el.removeEventListener("pointercancel", up);
        editor.classList.remove("panel-resizing");
      };
      el.addEventListener("pointermove", move);
      el.addEventListener("pointerup", up);
      el.addEventListener("pointercancel", up);
    });
  }

  drag(dockHandle, (e, start, before) => {
    const px = clampDockHeight(before.dock + (start.y - e.clientY), before.room);
    onDock(px / Math.max(1, window.innerHeight));
  });
  drag(sideHandle, (e, start, before) => {
    const px = clampSidebarWidth(before.side + (start.x - e.clientX), before.width);
    onSidebar(px / Math.max(1, window.innerWidth));
  });
  dockHandle.addEventListener("dblclick", () => onDock(null));
  sideHandle.addEventListener("dblclick", () => onSidebar(null));

  function translate() {
    dockHandle.title = t("ui.split.dock");
    dockHandle.setAttribute("aria-label", t("ui.split.dock"));
    sideHandle.title = t("ui.split.side");
    sideHandle.setAttribute("aria-label", t("ui.split.side"));
  }
  translate();

  const observer = new ResizeObserver(place);
  for (const el of [editor, timeline, dock, sidebar]) observer.observe(el);
  place();
  return { place, translate };
}
