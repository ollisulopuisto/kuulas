// The button icon set: 16 px stroke icons (24 px grid), one source for every button.
// A button asks for one with `data-icon="name"` (see setIcon); installIcons() writes one
// stylesheet that draws it as a CSS mask in front of the label, so it takes the text colour
// (currentColor), is never read by a screen reader (a pseudo-element), and survives the
// label being re-set with textContent. No emoji, no external files.

const s = (d) => d;
export const ICONS = {
  // An open ring: the busy state of a toolbar button (it turns while the command runs).
  ring: s("M12 3a9 9 0 1 0 9 9"),
  bolt: s("M13 3 5 13.5h6L10 21l9-11h-6.5Z"),
  gear: s(
    "M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4ZM10.3 3h3.4l.5 2.6 1.9 1.1 2.5-.9 1.7 3-2 1.7v3l2 1.7-1.7 3-2.5-.9-1.9 1.1-.5 2.6h-3.4l-.5-2.6-1.9-1.1-2.5.9-1.7-3 2-1.7v-3l-2-1.7 1.7-3 2.5.9 1.9-1.1Z",
  ),
  shield: s("M12 3 5 6v6c0 4.5 3 7.6 7 9 4-1.4 7-4.5 7-9V6Z"),
  undo: s("M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11"),
  redo: s("m15 14 5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13"),
  bookmark: s("M6 3h12v18l-6-4.5L6 21Z"),
  restore: s("M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2"),
  search: s("m21 21-4.3-4.3M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14Z"),
  play: s("M7 4.5v15l12-7.5Z"),
  stop: s("M6 6h12v12H6Z"),
  paste: s("M9 3h6v4H9ZM9 5H5v16h14V5h-4"),
  copy: s("M9 9h11v11H9ZM15 9V4H4v11h5"),
  rename: s("M4 20h4L19 9l-4-4L4 16ZM13 7l4 4"),
  trash: s("M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"),
  cut: s(
    "M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM8.1 7.9 20 20M8.1 16.1 20 4",
  ),
  check: s("m4 12.5 5 5L20 6.5"),
  close: s("M6 6l12 12M18 6 6 18"),
  fit: s("M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"),
  help: s(
    "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 17h.01",
  ),
  menu: s("M4 6h16M4 12h16M4 18h16"),
  follow: s("M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 8v8M8 12h8"),
  theme: s("M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 3v18M12 3a9 9 0 0 1 0 18"),
  older: s("m6 9 6 6 6-6"),
  import: s("M12 4v11M7 10l5 5 5-5M5 20h14"),
  export: s("M12 15V4M7 9l5-5 5 5M5 20h14"),
  reset: s("M4 4v6h6M4.5 15a8 8 0 1 0 1.2-8L4 10"),
  save: s("M5 4h11l3 3v13H5ZM8 4v5h7V4M8 20v-6h8v6"),
  folder: s("M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"),
  plus: s("M12 5v14M5 12h14"),
  transcribe: s("M4 6h16M4 11h9M4 16h16M4 21h7M17 11v6"),
  silence: s("M3 12h2M8 8v8M12 4v16M16 8v8M19 12h2M4 4l16 16"),
  resync: s("M4 8h13l-3-3M20 16H7l3 3"),
  automix: s("M6 4v16M12 4v16M18 4v16M4 8h4M10 15h4M16 10h4"),
  // Preview the mix: the automixer's faders with a play triangle.
  premix: s("M5 4v16M11 4v16M3 9h4M9 15h4M16 7.5v9l5.5-4.5Z"),
  layers: s("m12 3 9 5-9 5-9-5ZM3 13l9 5 9-5"),
  // The silent-state pair (docs/design/SILENCE-VISUALS.md): closed by Auto-Silence / mic kept
  // open. Also drawn on the timeline canvas (timeline.js drawIcon) from these same paths.
  lock: s("M6 11h12v9H6ZM8.5 11V8a3.5 3.5 0 0 1 7 0v3"),
  unlock: s("M6 11h12v9H6ZM8.5 11V8a3.5 3.5 0 0 1 6.8-1.2"),
  // A muted clip: a speaker crossed out (the user's mute, apart from the padlock of Auto-Silence).
  mute: s("M4 9.5h3.5L12 6v12l-4.5-3.5H4ZM16 9.5l5 5M21 9.5l-5 5"),
  // The workspaces' own toolbar buttons (owner 2026-12-11): Record (a dot in a ring), duck the
  // microphones (a level that dips), duck the music (a note), match loudness (bars made level).
  record: s("M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z"),
  duck: s("M3 7h4l3 10h4l3-10h4"),
  music: s("M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z"),
  loudness: s("M5 20v-6M10 20v-9M15 20v-9M20 20v-6M3 6h18"),
  // The sidebar tabs (Clipboard uses paste, Markers bookmark, History restore): sliders for the
  // Inspector's fields, two ticked rows for the Candidates to accept.
  inspector: s("M4 7h9M17 7h3M4 17h3M11 17h9M15 4v6M9 14v6"),
  candidates: s("m4 7 2 2 3.5-4M13 7h7M4 17l2 2 3.5-4M13 17h7"),
  // Missing media: a plain warning triangle.
  alert: s("M12 3.5 2.5 20h19ZM12 10v4.5M12 17.5h.01"),
  // The command icons (command-icons.js, owner 2026-12-12): one for each command group and
  // one for each common command, so the palette and any pinned button show a picture.
  eye: s("M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12ZM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z"),
  clip: s("M3 7h18v10H3ZM7 10v4M10 9v6M13 11v2M16 10v4"),
  track: s("M3 5h18v5H3ZM3 14h18v5H3Z"),
  panel: s("M3 4h18v16H3ZM15 4v16"),
  workspace: s("M3 3h18v18H3ZM3 9h18M9 9v12"),
  start: s("M6 5v14M18 6l-8 6 8 6Z"),
  end: s("M18 5v14M6 6l8 6-8 6Z"),
  left: s("m15 6-6 6 6 6"),
  right: s("m9 6 6 6-6 6"),
  up: s("m6 15 6-6 6 6"),
  markin: s("M9 4H5v16h4M13 8l4 4-4 4"),
  markout: s("M15 4h4v16h-4M11 8l-4 4 4 4"),
  select: s("M4 7V4h3M10 4h4M17 4h3v3M20 10v4M20 17v3h-3M14 20h-4M7 20H4v-3M4 14v-4"),
  target: s("M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 2v4M12 18v4M2 12h4M18 12h4"),
  clock: s("M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5l3 2"),
  series: s("M4 9h16v11H4ZM6 6h12M8 3h8"),
  keyboard: s("M2 6h20v12H2ZM6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"),
  loop: s("m17 2 3 3-3 3M4 11V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3M20 13v2a4 4 0 0 1-4 4H4"),
  zoomin: s("m21 21-4.3-4.3M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14ZM11 8v6M8 11h6"),
  zoomout: s("m21 21-4.3-4.3M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14ZM8 11h6"),
  globe: s(
    "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM3 12h18M12 3c2.5 2.5 3.8 5.5 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.5-3.8-9S9.5 5.5 12 3Z",
  ),
  group: s("M2 2h20v20H2ZM6 6h5v5H6ZM13 13h5v5h-5Z"),
  ungroup: s("M3 3h8v8H3ZM13 13h8v8h-8Z"),
  merge: s("M6 3v4a5 5 0 0 0 5 5h2a5 5 0 0 0 5-5V3M12 12v9"),
  trim: s("M4 4v16M20 12H9M13 8l-4 4 4 4"),
  minus: s("M5 12h14"),
  fade: s("M3 20 21 4M3 20h18"),
  solo: s("M3 18v-6a9 9 0 0 1 18 0v6M3 14h4v7H3ZM17 14h4v7h-4Z"),
  file: s("M6 3h8l5 5v13H6ZM14 3v5h5"),
  chart: s("M4 20V10M10 20V4M16 20v-7M2 20h20"),
};

/** The stylesheet text: one `[data-icon]` rule per icon, inside the shared `.button` rule. */
export function iconCss() {
  const rules = Object.entries(ICONS).map(([name, d]) => {
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='${d}'/></svg>`;
    const url = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
    return `.button[data-icon="${name}"]::before,.tab-icon[data-icon="${name}"],.cmd-icon[data-icon="${name}"]{-webkit-mask-image:${url};mask-image:${url}}`;
  });
  const base =
    '.button[data-icon]::before{content:"";flex:none;width:16px;height:16px;background:currentColor;-webkit-mask:center/contain no-repeat;mask:center/contain no-repeat}';
  // A sidebar tab draws its icon on a span of its own, sized to the tab text (1.15em).
  const tab =
    ".tab-icon{flex:none;width:1.15em;height:1.15em;vertical-align:-0.2em;background:currentColor;-webkit-mask:center/contain no-repeat;mask:center/contain no-repeat}";
  // A palette row's icon (command-icons.js): a group's icon is drawn dimmer than a command's own.
  const cmd =
    '.cmd-icon{flex:none;width:16px;height:16px;background:currentColor;-webkit-mask:center/contain no-repeat;mask:center/contain no-repeat}.cmd-icon[data-own="false"]{opacity:.45}';
  // the shorthands above reset the image, so the per-icon rules come after them
  return [base, tab, cmd, ...rules].join("\n");
}

export function installIcons(doc = document) {
  if (doc.getElementById("icon-styles")) return;
  const style = doc.createElement("style");
  style.id = "icon-styles";
  style.textContent = iconCss();
  doc.head.append(style);
}

/** Give a button its icon (an unknown name is a programming error and throws). */
export function setIcon(button, name) {
  if (!(name in ICONS)) throw new Error(`no icon "${name}"`);
  button.dataset.icon = name;
  return button;
}
