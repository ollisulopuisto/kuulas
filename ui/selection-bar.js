// The bar beside a selection on the timeline (WP91 part B); selection-bar-model.js decides what it
// offers and where it goes. It never takes the focus, so every key goes on working on the
// timeline, and it is away while the pointer is down on the timeline.
import { commandIcon } from "./command-icons.js";
import { setIcon } from "./icons.js";
import { barButtons, barPlace, barTarget, shortKey } from "./selection-bar-model.js";

export function createSelectionBar({ root, stage, registry, getState, box, t, keyOf, onMore }) {
  let pressed = false;
  let drawn = "";
  let queued = false;
  let kind = null;

  function tipOf(id) {
    const key = keyOf(id);
    const hint = t(`cmd.${id}.hint`);
    return key ? `${hint} (${key})` : hint;
  }

  function draw(ids, state) {
    const items = ids.map((id) => ({
      id,
      label: t(`cmd.${id}`),
      key: shortKey(keyOf(id)),
      tip: tipOf(id),
      enabled: registry.can(id, state),
      icon: commandIcon(id).icon,
    }));
    const signature = JSON.stringify([items, t("ui.selbar.more")]);
    if (signature === drawn) return;
    drawn = signature;
    const make = (label, dataset) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "button small ghost";
      button.tabIndex = -1; // the keys and the right-click menu do the same from the keyboard
      Object.assign(button.dataset, dataset);
      const text = document.createElement("span");
      text.textContent = label;
      button.append(text);
      return button;
    };
    const buttons = items.map((item) => {
      const button = make(item.label, { id: item.id, tip: item.tip });
      button.setAttribute("aria-disabled", String(!item.enabled));
      setIcon(button, item.icon);
      if (item.key) {
        const key = document.createElement("kbd");
        key.textContent = item.key;
        button.append(key);
      }
      return button;
    });
    root.replaceChildren(...buttons, make(t("ui.selbar.more"), { more: "" }));
  }

  function refresh() {
    const state = getState();
    const target =
      pressed || state.selectionBar === false || state.workspace !== "edit"
        ? null
        : barTarget(state);
    kind = target?.kind ?? null;
    if (target === null) {
      root.hidden = true;
      return;
    }
    draw(barButtons(target.kind), state);
    root.hidden = false; // it has a size only when it shows
    const place = barPlace({
      target,
      view: state,
      ...box(),
      bar: { width: root.offsetWidth, height: root.offsetHeight },
    });
    root.hidden = place === null;
    if (place === null) return;
    root.style.left = `${Math.round(place.left)}px`;
    root.style.top = `${Math.round(place.top)}px`;
  }

  function update() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      refresh();
    });
  }

  root.addEventListener("pointerdown", (event) => event.preventDefault());
  root.addEventListener("click", (event) => {
    const button = event.target.closest?.("button");
    if (!button || button.getAttribute("aria-disabled") === "true") return;
    if (button.dataset.id) registry.run(button.dataset.id, null, getState());
    else onMore(kind, button.getBoundingClientRect());
  });
  stage.addEventListener("pointerdown", (event) => {
    if (root.contains(event.target)) return; // hiding it under the press would lose the click
    pressed = true;
    update();
  });
  for (const name of ["pointerup", "pointercancel"])
    window.addEventListener(
      name,
      () => {
        if (!pressed) return;
        pressed = false;
        update();
      },
      true,
    );
  new ResizeObserver(update).observe(stage);

  return { update };
}
