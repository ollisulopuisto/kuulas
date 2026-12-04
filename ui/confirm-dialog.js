import { enhanceDialog } from "./dialog-keys.js";

/**
 * A small modal question. `choose({ title, body, buttons })` -> Promise<value>: each button is
 * { label, value, icon?, primary?, cancel? }. The `cancel` one has the focus, so a stray Enter
 * changes nothing, and Esc picks it (dialog-keys.js). `ask({ title, body, confirm, cancel })`
 * is the two-button form: Promise<boolean>.
 */
export function createConfirmDialog({ t }) {
  const dialog = document.createElement("dialog");
  dialog.className = "cheatsheet sync-confirm";
  dialog.setAttribute("aria-labelledby", "confirm-dialog-title");
  const heading = document.createElement("h2");
  heading.id = "confirm-dialog-title";
  const message = document.createElement("p");
  const footer = document.createElement("div");
  footer.className = "cheatsheet-footer";
  dialog.append(heading, message, footer);
  document.body.append(dialog);
  enhanceDialog(dialog, { t });

  function choose({ title, body, buttons }) {
    heading.textContent = title;
    message.textContent = body;
    let focus = null;
    footer.replaceChildren(
      ...buttons.map((spec) => {
        const item = document.createElement("button");
        item.type = "button";
        item.className = `button block ${spec.primary ? "primary" : ""}`.trim();
        item.textContent = spec.label;
        if (spec.icon) item.dataset.icon = spec.icon;
        if (spec.cancel) {
          item.dataset.dialogCancel = "";
          focus = item;
        }
        // The callers list the buttons with the primary one last (a dialog footer's order).
        if (spec.primary) item.setAttribute("data-dialog-primary", "");
        item.addEventListener("click", () => dialog.close(spec.value));
        return item;
      }),
    );
    const cancelValue = buttons.find((spec) => spec.cancel)?.value ?? null;
    return new Promise((resolve) => {
      dialog.addEventListener("close", () => resolve(dialog.returnValue || cancelValue), {
        once: true,
      });
      dialog.returnValue = "";
      dialog.showModal();
      (focus ?? footer.querySelector("button"))?.focus();
    });
  }

  return {
    choose,
    async ask({ title, body, confirm, cancel }) {
      const answer = await choose({
        title,
        body,
        buttons: [
          { label: cancel, value: "cancel", icon: "close", cancel: true },
          { label: confirm, value: "confirm", icon: "check", primary: true },
        ],
      });
      return answer === "confirm";
    },
  };
}
