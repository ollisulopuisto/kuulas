import { enhanceDialog } from "./dialog-keys.js";

/**
 * A small modal "Are you sure?": `ask({ title, body, confirm, cancel })` -> Promise<boolean>.
 * Cancel has the focus, so a stray Enter changes nothing; Esc cancels (dialog-keys.js).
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
  const button = (extra, value) => {
    const item = document.createElement("button");
    item.type = "button";
    item.className = `button block ${extra}`.trim();
    item.addEventListener("click", () => dialog.close(value));
    return item;
  };
  const cancelButton = button("", "cancel");
  const confirmButton = button("primary", "confirm");
  cancelButton.dataset.icon = "close";
  confirmButton.dataset.icon = "check";
  cancelButton.dataset.dialogCancel = "";
  confirmButton.dataset.dialogPrimary = "";
  footer.append(cancelButton, confirmButton);
  dialog.append(heading, message, footer);
  document.body.append(dialog);
  enhanceDialog(dialog, { t });

  return {
    ask({ title, body, confirm, cancel }) {
      heading.textContent = title;
      message.textContent = body;
      confirmButton.textContent = confirm;
      cancelButton.textContent = cancel;
      return new Promise((resolve) => {
        dialog.addEventListener("close", () => resolve(dialog.returnValue === "confirm"), {
          once: true,
        });
        dialog.returnValue = "cancel";
        dialog.showModal();
        cancelButton.focus();
      });
    },
  };
}
