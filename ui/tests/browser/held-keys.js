// The keyboard and the menu bar of the editor, with a counter on what a held key redraws.
import { onLanguageChange, setCatalogs, setLanguageNow, t } from "../../i18n.js";
import { setupKeyboard } from "../../shell-keys.js";
import { getState } from "../../store.js";

const nothing = new Proxy({}, { get: () => () => {} });
let refreshed = 0;
const result = {};
try {
  setCatalogs({ en: await (await fetch("/api/locales/en")).json(), fi: {} });
  setLanguageNow("en");
  setupKeyboard({
    actions: nothing,
    app: new Proxy({ getState }, { get: (app, name) => app[name] ?? (() => {}) }),
    t,
    notify() {},
    onLanguageChange,
    onRefresh: () => {
      refreshed += 1;
    },
  });
  const bar = document.getElementById("menubar");
  const key = (type, shiftKey) =>
    document.dispatchEvent(
      new KeyboardEvent(type, { key: "Shift", code: "ShiftLeft", shiftKey, bubbles: true }),
    );
  const draws = (run) => {
    const seen = new MutationObserver(() => {});
    seen.observe(bar, { childList: true });
    refreshed = 0;
    run();
    const made = seen.takeRecords().length;
    seen.disconnect();
    return { menu: made > 0, page: refreshed };
  };
  result.closed = draws(() => {
    key("keydown", true);
    key("keyup", false);
  });
  bar.querySelectorAll(".menu-title")[1].click(); // Edit: Undo becomes Redo under Shift
  const items = () => [...bar.querySelectorAll(".menu-item")].map((n) => n.textContent).join("|");
  const before = items();
  result.open = draws(() => key("keydown", true));
  result.swapped = items() !== before;
  key("keyup", false);
  result.back = items() === before;
} catch (error) {
  result.harnessError = String(error.stack ?? error);
}
document.getElementById("result").textContent = JSON.stringify(result);
