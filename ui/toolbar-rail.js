// The toolbar rail (WP86, docs/design/TOOLBAR.md): a vertical strip left of the track headers.
// toolbar-items.js says what the buttons are; this draws them and runs the command a click names.
// The buttons are created once per layout and only their text, tip and enabled state are updated,
// in place: a button never moves because something else changed. Updates are coalesced into one
// frame and skipped when nothing the user can see has changed.
import { setIcon } from "./icons.js";
import { toolbarItems } from "./toolbar-items.js";
import { dropIndex, outsideRail, stepButton } from "./toolbar-model.js";

/** The extra button's place in the map; no command has this id. */
const EXTRA = "extra";
/** The user's own buttons: the ones that move and can be removed. */
const OWN = ".rail-btn:not(.rail-extra)";

export function createToolbarRail({
  root,
  editor,
  registry,
  getState,
  t,
  keyOf,
  run,
  onContext = null,
  onMove = null,
  onRemove = null,
  extra = () => null,
  layout,
  mode,
  visible,
}) {
  const current = { layout, mode, visible };
  const buttons = new Map();
  let builtFor = "";
  let drawn = "";
  let queued = false;
  let refocus = null; // the id whose button gets the focus back after a rebuild
  const DRAG_PX = 5;

  const add = document.createElement("button");
  add.type = "button";
  add.className = "button rail-add";
  setIcon(add, "plus");
  const addLabel = document.createElement("span");
  addLabel.className = "rail-label";
  add.append(addLabel);
  add.addEventListener("click", () => run("view.toolbar_add"));

  const keyFor = (withExtra) => [...current.layout, withExtra ? EXTRA : ""].join("\n");
  // `extra(layout)`: one more item after the user's own, or null. It is not theirs to move or remove.
  function build(withExtra) {
    buttons.clear();
    const nodes = [...current.layout, ...(withExtra ? [EXTRA] : [])].map((id) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "button ghost rail-btn";
      button.dataset.id = id;
      if (id === EXTRA) button.classList.add("rail-extra");
      const label = document.createElement("span");
      label.className = "rail-label";
      const badge = document.createElement("span");
      badge.className = "rail-badge";
      button.append(label, badge);
      buttons.set(id, button);
      return button;
    });
    root.replaceChildren(...nodes, add);
    builtFor = keyFor(withExtra);
  }

  function refresh() {
    editor.dataset.rail = current.visible ? current.mode : "off";
    root.hidden = !current.visible;
    if (!current.visible) return;
    const items = toolbarItems({ layout: current.layout, registry, state: getState(), t, keyOf });
    const shown = extra(current.layout);
    if (shown) items.push(shown);
    const signature = JSON.stringify([
      current.mode,
      items.map((item) => [
        item.id,
        item.label,
        item.tip,
        item.enabled,
        item.icon,
        item.badge,
        item.busy,
      ]),
    ]);
    if (signature === drawn) return;
    addLabel.textContent = t("ui.rail.add");
    add.dataset.tip = t("ui.rail.add_tip");
    add.setAttribute("aria-label", t("cmd.view.toolbar_add"));
    addLabel.classList.toggle("visually-hidden", current.mode !== "labels");
    drawn = signature;
    if (keyFor(shown !== null) !== builtFor) {
      build(shown !== null);
      if (refocus) buttons.get(refocus)?.focus();
      refocus = null;
    }
    for (const item of items) {
      const button = buttons.get(item === shown ? EXTRA : item.id);
      button.dataset.id = item.id; // the extra button's command changes with its state
      button.querySelector(".rail-label").textContent = item.label;
      button.dataset.tip = item.tip;
      const badge = button.querySelector(".rail-badge");
      badge.textContent = item.badge ?? "";
      badge.hidden = item.badge === null;
      button.setAttribute("aria-label", item.badge ? `${item.label} (${item.badge})` : item.label);
      button.setAttribute("aria-disabled", String(!item.enabled));
      button.toggleAttribute("data-busy", item.busy === true);
      button.setAttribute("aria-busy", String(item.busy === true));
      if (item.icon) setIcon(button, item.icon);
      else delete button.dataset.icon;
      // A button without an icon always shows its text, so it is never empty.
      const showText = current.mode === "labels" || !item.icon;
      button.querySelector(".rail-label").classList.toggle("visually-hidden", !showText);
    }
  }

  function update() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      refresh();
    });
  }

  let swallowClick = false;
  root.addEventListener("click", (event) => {
    if (swallowClick) {
      swallowClick = false;
      return;
    }
    const button = event.target.closest?.(".rail-btn");
    if (!button || button.getAttribute("aria-disabled") === "true") return;
    run(button.dataset.id);
  });

  // Drag to reorder: the user's own hand is the only thing that moves a button. A press that
  // moves less than DRAG_PX is a click; Escape or a drop outside the rail changes nothing.
  root.addEventListener("pointerdown", (event) => {
    const button = event.target.closest?.(OWN);
    if (!button || !onMove || event.button !== 0) return;
    const id = button.dataset.id;
    const startY = event.clientY;
    const startX = event.clientX;
    let dragging = false;
    let to = 0;
    const ghost = document.createElement("div");
    ghost.className = "rail-remove-preview";
    ghost.textContent = t("ui.rail.drop_remove");
    ghost.hidden = true;
    document.body.append(ghost);
    const marker = document.createElement("div");
    marker.className = "rail-drop";
    const from = current.layout.indexOf(id);

    function place(y) {
      const nodes = [...root.querySelectorAll(OWN)];
      const mids = nodes.map((node) => {
        const box = node.getBoundingClientRect();
        return box.top + box.height / 2;
      });
      to = dropIndex(mids, from, y);
      const others = nodes.filter((node) => node !== button);
      const rootBox = root.getBoundingClientRect();
      const edge =
        to < others.length
          ? others[to].getBoundingClientRect().top
          : (others.at(-1)?.getBoundingClientRect().bottom ?? rootBox.top);
      marker.style.top = `${edge - rootBox.top + root.scrollTop - 1}px`;
    }
    function finish() {
      root.removeEventListener("pointermove", move);
      root.removeEventListener("pointerup", up);
      root.removeEventListener("pointercancel", cancel);
      document.removeEventListener("keydown", key, true);
      marker.remove();
      ghost.remove();
      button.classList.remove("removing");
      button.classList.remove("dragging");
      if (button.hasPointerCapture?.(event.pointerId))
        button.releasePointerCapture(event.pointerId);
    }
    function move(e) {
      if (!dragging) {
        if (Math.hypot(e.clientX - startX, e.clientY - startY) < DRAG_PX) return;
        dragging = true;
        button.classList.add("dragging");
        root.append(marker);
      }
      const away =
        Boolean(onRemove) && outsideRail(root.getBoundingClientRect(), e.clientX, e.clientY);
      marker.hidden = away;
      ghost.hidden = !away;
      ghost.style.left = `${e.clientX + 12}px`;
      ghost.style.top = `${e.clientY + 12}px`;
      button.classList.toggle("removing", away);
      if (!away) place(e.clientY);
    }
    function up(e) {
      const remove =
        dragging && onRemove && outsideRail(root.getBoundingClientRect(), e.clientX, e.clientY);
      finish();
      if (!dragging) return;
      swallowClick = true;
      setTimeout(() => {
        swallowClick = false;
      }, 0);
      if (remove) {
        onRemove(id);
        requestAnimationFrame(() => add.focus());
      } else if (to !== from) {
        refocus = id;
        onMove(id, to);
      }
    }
    function cancel() {
      finish();
    }
    function key(e) {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      finish();
      if (dragging) {
        swallowClick = true;
        setTimeout(() => {
          swallowClick = false;
        }, 0);
      }
    }
    button.setPointerCapture?.(event.pointerId);
    root.addEventListener("pointermove", move);
    root.addEventListener("pointerup", up);
    root.addEventListener("pointercancel", cancel);
    document.addEventListener("keydown", key, true);
  });

  // Alt+Up / Alt+Down on a focused button moves it one place.
  root.addEventListener("keydown", (event) => {
    const button = event.target.closest?.(OWN);
    if (!button || !onMove || !event.altKey) return;
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    const id = button.dataset.id;
    const next = stepButton(current.layout, id, event.key === "ArrowUp" ? -1 : 1);
    if (next === current.layout) return;
    refocus = id;
    onMove(id, next.indexOf(id));
  });

  // Right-click on a button: the owner of the menu (Remove from toolbar) is app.js.
  root.addEventListener("contextmenu", (event) => {
    if (!onContext) return;
    const button = event.target.closest?.(OWN);
    event.preventDefault();
    onContext(button?.dataset.id ?? null, event); // null: the empty part of the rail
  });

  return {
    update,
    layout: () => current.layout,
    setLayout(next) {
      current.layout = next;
      drawn = "";
      update();
    },
    setMode(next) {
      current.mode = next;
      drawn = "";
      update();
    },
    setVisible(next) {
      current.visible = next;
      drawn = "";
      update();
    },
  };
}
