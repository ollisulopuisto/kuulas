// The buttons that are there in every workspace (owner 2026-12-22, docs/design/CALM-EDIT.md):
// command search, Undo, Redo, Import and Export, above the workspace switch. What is under the
// switch changes with the workspace (toolbar-rail.js); this never does, and the user cannot move
// or remove these. Created once; only the text, the tip and the enabled state are updated.
import { setIcon } from "./icons.js";
import { RAIL_SEARCH, toolbarItems } from "./toolbar-items.js";
import { ALWAYS_BUTTONS } from "./toolbar-model.js";

/** Undo and Redo are known by their arrows and share a row as icons; the rest show their name. */
const ICON_ONLY = new Set(["edit.undo", "edit.redo"]);

export function createAlwaysBar({ root, registry, getState, t, keyOf, run }) {
  const make = (id) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "button always-btn";
    button.dataset.id = id;
    const label = document.createElement("span");
    label.className = "rail-label";
    label.classList.toggle("visually-hidden", ICON_ONLY.has(id));
    button.append(label);
    return button;
  };
  const buttons = new Map([RAIL_SEARCH.command, ...ALWAYS_BUTTONS].map((id) => [id, make(id)]));
  buttons.get(RAIL_SEARCH.command).classList.add("always-search");
  root.replaceChildren(...buttons.values());
  let drawn = "";
  let queued = false;

  function refresh() {
    const key = keyOf(RAIL_SEARCH.command);
    const tip = t("ui.search.label");
    const items = [
      {
        id: RAIL_SEARCH.command,
        label: t(RAIL_SEARCH.label),
        tip: key ? `${tip} (${key})` : tip,
        enabled: true,
        icon: RAIL_SEARCH.icon,
      },
      ...toolbarItems({ layout: ALWAYS_BUTTONS, registry, state: getState(), t, keyOf }),
    ];
    const signature = JSON.stringify(items);
    if (signature === drawn) return;
    drawn = signature;
    for (const item of items) {
      const button = buttons.get(item.id);
      button.querySelector(".rail-label").textContent = item.label;
      button.dataset.tip = item.tip;
      button.setAttribute("aria-label", item.label);
      button.setAttribute("aria-disabled", String(!item.enabled));
      setIcon(button, item.icon);
    }
  }

  root.addEventListener("click", (event) => {
    const button = event.target.closest?.(".always-btn");
    if (!button || button.getAttribute("aria-disabled") === "true") return;
    run(button.dataset.id);
  });

  return {
    update() {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        refresh();
      });
    },
  };
}
