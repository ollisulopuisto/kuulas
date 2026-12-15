// The copy editor (dev only, owner 2026-12-15, after Robin Sloan's "Getting the stank off"):
// F8, or the chip in the corner, turns on edit mode; a click on any text then opens a small
// panel with the catalog key(s) it came from and its English and Finnish strings, which
// save straight into src/kuulas/locales (copy_edit.py) and reload the page.
//
// It must never reach the app: scripts/stage_bundle.py leaves this file out of the bundle,
// app.js imports it only when GET /api/dev/copy-edit answers, and that route exists only
// with KUULAS_COPY_EDIT=1 in a checkout. Its own words are English literals on purpose
// (they must not ship in the catalogs); ui/tests/text.test.js skips this file.

const PLACEHOLDER = /\{(key:[\w.-]+|\w+)\}/g;
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The placeholder names in a text, sorted, once each. */
export function placeholders(text) {
  return [...new Set([...text.matchAll(PLACEHOLDER)].map((m) => m[1]))].sort();
}

// A template as a whole-text pattern: each placeholder stands for any text.
function pattern(template) {
  let out = "";
  let at = 0;
  for (const m of template.matchAll(PLACEHOLDER)) {
    out += `${escapeRegex(template.slice(at, m.index))}[\\s\\S]+?`;
    at = m.index + m[0].length;
  }
  return new RegExp(`^${out}${escapeRegex(template.slice(at))}$`);
}

// Every (key, form, template) of a catalog; a plural's forms one by one.
function* entries(catalog) {
  for (const [key, value] of Object.entries(catalog)) {
    if (typeof value === "string") yield [key, null, value];
    else if (value && typeof value === "object") {
      for (const [form, text] of Object.entries(value)) yield [key, form, text];
    }
  }
}

/**
 * The keys a clicked element's texts can have come from. `keys`: its data-i18n keys,
 * listed first; `texts`: what it shows (text, title, aria-label, placeholder). Returns
 * [{ key, form }] in catalog order, each once.
 */
export function candidates(catalog, { keys = [], texts = [] }) {
  const found = [];
  const seen = new Set();
  const add = (key, form) => {
    const id = `${key}\u0000${form}`;
    if (seen.has(id)) return;
    seen.add(id);
    found.push({ key, form });
  };
  for (const key of keys) if (key in catalog) add(key, null);
  const wanted = texts.map((text) => text.replace(/\s+/g, " ").trim()).filter(Boolean);
  if (wanted.length === 0) return found;
  // Word for word first, then the templates a filled-in text fits.
  for (const [key, form, template] of entries(catalog)) {
    if (template && wanted.includes(template)) add(key, form);
  }
  for (const [key, form, template] of entries(catalog)) {
    // A template that is only placeholders and punctuation ("{name}", "{a} · {b}")
    // would match any text at all.
    if (!/\p{L}/u.test(template.replace(PLACEHOLDER, ""))) continue;
    if (!template.includes("{")) continue;
    const fits = pattern(template);
    if (wanted.some((text) => fits.test(text))) add(key, form);
  }
  return found;
}

/**
 * The saves one Save makes: for each language whose text was changed from the first ticked
 * key's, every ticked key that said the same there gets the new text (a word used in many
 * places changes in all of them). [{ key, lang, text, form }].
 */
export function plannedSaves(items, ticked, catalogs, edited) {
  const chosen = items.filter((_item, i) => ticked[i]);
  if (chosen.length === 0) return [];
  const say = (lang, { key, form }) => {
    const entry = catalogs[lang]?.[key];
    return (form ? entry?.[form] : entry) ?? "";
  };
  const out = [];
  for (const [lang, text] of Object.entries(edited)) {
    const was = say(lang, chosen[0]);
    if (text === was) continue;
    for (const item of chosen) {
      if (say(lang, item) === was) out.push({ key: item.key, lang, text, form: item.form });
    }
  }
  return out;
}

// -- the page part: only ever run in a checkout ---------------------------------------------

const STYLE = `
.ce-chip{position:fixed;left:8px;bottom:36px;z-index:9000;font:12px system-ui;padding:4px 8px;
 border-radius:6px;border:1px dashed #c2410c;background:#fff7ed;color:#7c2d12;cursor:pointer}
.ce-chip[aria-pressed="true"]{background:#c2410c;color:#fff}
body[data-copy-edit] *:hover{outline:1px dashed #c2410c;outline-offset:1px;cursor:text}
.ce-panel{position:fixed;z-index:9001;width:min(440px,90vw);max-height:80vh;overflow:auto;
 font:13px system-ui;background:#fff;color:#111;border:1px solid #888;border-radius:8px;
 box-shadow:0 6px 24px rgba(0,0,0,.25);padding:10px;display:grid;gap:8px}
.ce-keys{display:grid;gap:2px;max-height:9em;overflow:auto;font:12px ui-monospace,monospace}
.ce-panel textarea{font:13px ui-monospace,monospace;width:100%}
.ce-panel textarea{min-height:3.2em;resize:vertical}
.ce-panel .ce-row{display:flex;gap:8px;justify-content:flex-end}
.ce-panel .ce-error{color:#b91c1c;white-space:pre-wrap}
`;

// What one element shows, and its data-i18n keys.
function textsOf(node) {
  const out = [node.textContent ?? ""];
  for (const name of ["title", "aria-label", "placeholder", "data-tip"]) {
    const value = node.getAttribute?.(name);
    if (value) out.push(value);
  }
  return out;
}

function keysOf(node) {
  const data = node.dataset ?? {};
  return ["i18n", "i18nTitle", "i18nAriaLabel"].map((name) => data[name]).filter(Boolean);
}

const normal = (text) => text.replace(/\s+/g, " ").trim();

/**
 * The clicked element's own candidates; only when it has none, its parent's, then the next.
 * `traced`: text -> keys t() really made it from (setTracer), listed before the rest and
 * marked `drawn`.
 */
export function nearestCandidates(catalog, element, traced = new Map(), depth = 3) {
  for (let node = element, at = 0; node && at < depth; node = node.parentElement, at += 1) {
    const texts = textsOf(node);
    const made = texts.flatMap((text) => [...(traced.get(normal(text)) ?? [])]);
    const found = candidates(catalog, { keys: [...keysOf(node), ...made], texts });
    if (found.length > 0) return found.map((item) => ({ ...item, drawn: made.includes(item.key) }));
  }
  return [];
}

/** Wire the editor into the page. `catalogs`: { en, fi } as served by /api/locales. */
export function start({ document, fetch, catalogs, language, reload, setTracer, rerender }) {
  // Which keys made which text: recorded from now on, so draw everything once more.
  const traced = new Map();
  setTracer((key, text) => {
    const at = normal(text);
    if (!at) return;
    if (!traced.has(at)) traced.set(at, new Set());
    traced.get(at).add(key);
  });
  rerender();
  const style = document.createElement("style");
  style.textContent = STYLE;
  document.head.append(style);
  const chip = document.createElement("button");
  chip.type = "button";
  chip.className = "ce-chip";
  chip.setAttribute("aria-pressed", "false");
  chip.textContent = "Edit copy (F8)";
  document.body.append(chip);
  let panel = null;

  const setOn = (on) => {
    document.body.toggleAttribute("data-copy-edit", on);
    chip.setAttribute("aria-pressed", String(on));
    if (!on) closePanel();
  };
  const closePanel = () => {
    panel?.remove();
    panel = null;
  };
  chip.addEventListener("click", () => setOn(!document.body.hasAttribute("data-copy-edit")));
  document.addEventListener(
    "keydown",
    (event) => {
      if (event.key !== "F8") return;
      event.preventDefault();
      event.stopPropagation();
      setOn(!document.body.hasAttribute("data-copy-edit"));
    },
    true,
  );

  const stringOf = (lang, { key, form }) => {
    const entry = catalogs[lang]?.[key];
    return (form ? entry?.[form] : entry) ?? "";
  };

  function open(found, x, y) {
    closePanel();
    panel = document.createElement("div");
    panel.className = "ce-panel";
    panel.style.left = `${Math.min(x, globalThis.innerWidth - 460)}px`;
    panel.style.top = `${Math.min(y + 12, globalThis.innerHeight - 320)}px`;
    // Ticked: the keys the page really drew this text from (or the first, if none known).
    const anyDrawn = found.some((item) => item.drawn);
    const boxes = found.map((item, i) => {
      const label = document.createElement("label");
      const box = document.createElement("input");
      box.type = "checkbox";
      box.checked = anyDrawn ? item.drawn === true : i === 0;
      label.append(box, ` ${item.key}${item.form ? ` [${item.form}]` : ""}`);
      return { label, box };
    });
    const list = document.createElement("div");
    list.className = "ce-keys";
    list.append(...boxes.map((b) => b.label));
    const areas = {};
    const fields = [];
    for (const lang of [language, ...Object.keys(catalogs).filter((l) => l !== language)]) {
      const label = document.createElement("label");
      label.textContent = lang;
      const area = document.createElement("textarea");
      area.dataset.lang = lang;
      label.append(area);
      areas[lang] = area;
      fields.push(label);
    }
    const error = document.createElement("div");
    error.className = "ce-error";
    const row = document.createElement("div");
    row.className = "ce-row";
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = "Cancel (Esc)";
    const save = document.createElement("button");
    save.type = "button";
    save.textContent = "Save (Cmd+Enter)";
    row.append(cancel, save);
    const ticked = () => boxes.map((b) => b.box.checked);
    const fill = () => {
      const first = found[ticked().indexOf(true)] ?? found[0];
      for (const [lang, area] of Object.entries(areas)) area.value = stringOf(lang, first);
      const names = placeholders(stringOf("en", first)).join(", ") || "none";
      error.textContent = `placeholders: ${names}`;
    };
    for (const { box } of boxes) box.addEventListener("change", fill);
    cancel.addEventListener("click", closePanel);
    async function commit() {
      const edited = Object.fromEntries(Object.entries(areas).map(([l, a]) => [l, a.value]));
      for (const body of plannedSaves(found, ticked(), catalogs, edited)) {
        const answer = await fetch("/api/dev/copy-edit", {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        });
        if (!answer.ok) {
          error.textContent = `${body.key} ${body.lang}: ${(await answer.json()).detail ?? answer.status}`;
          return;
        }
      }
      reload();
    }
    save.addEventListener("click", () => void commit());
    panel.addEventListener("keydown", (event) => {
      event.stopPropagation();
      if (event.key === "Escape") closePanel();
      if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) void commit();
    });
    panel.append(list, ...fields, error, row);
    // An open modal dialog makes the rest of the page inert: the panel goes inside it.
    const modal = [...document.querySelectorAll("dialog[open]")].findLast((d) =>
      d.matches(":modal"),
    );
    (modal ?? document.body).append(panel);
    fill();
    areas[language].focus();
  }

  document.addEventListener(
    "click",
    (event) => {
      if (!document.body.hasAttribute("data-copy-edit")) return;
      if (event.target === chip || panel?.contains(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
      const found = nearestCandidates(catalogs[language] ?? {}, event.target, traced);
      if (found.length === 0) {
        closePanel();
        return;
      }
      open(found, event.clientX, event.clientY);
    },
    true,
  );
}
