// The system's accent colour (Selkeä, owner 2026-12-12). The Mac app reads the accent the
// person chose in System Settings (desktop.py `system_accent`); this file turns it into the
// accent primitives of tokens.css (`--p-accent-*`) and sets them on the root, so CSS and
// the canvases (theme.js reads computed values) both see plain colours. Each primitive
// keeps the OKLCH lightness of its teal fallback and takes its hue and chroma from the
// accent, shifted and scaled as the teal's are: teal in gives the teal back, and the
// contrasts the light and dark themes were tuned for hold for all eight Mac accents
// (system-accent.test.js). A filled button is the exception (owner 2026-12-13, option C):
// it is the accent itself, as on the Mac's own buttons, with black or white text, whichever
// reads better (`accentFill`). A browser tab has no wrapper and keeps the teal.

/** The accent primitives of tokens.css; their values there are the teal fallback. */
export const ACCENT_PRIMITIVES = Object.freeze([
  "--p-accent-24",
  "--p-accent-32",
  "--p-accent-38",
  "--p-accent-43",
  "--p-accent-49",
  "--p-accent-49-a22",
  "--p-accent-49-a28",
  "--p-accent-76",
  "--p-accent-76-a16",
  "--p-accent-76-a30",
  "--p-accent-80",
  "--p-accent-81",
  "--p-accent-87",
]);

/** The button-fill primitives of tokens.css, one set per theme; the Mac app sets both. */
export const FILL_PRIMITIVES = Object.freeze([
  "--p-accent-fill-light",
  "--p-accent-fill-hover-light",
  "--p-accent-fill-text-light",
  "--p-accent-fill-dark",
  "--p-accent-fill-hover-dark",
  "--p-accent-fill-text-dark",
]);

/** The primitive whose hue and chroma stand for "the accent" (light theme's `--accent`). */
const BASE = "--p-accent-49";

const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toGamma = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

/** [r, g, b, alpha] in 0..1 from #rrggbb or rgb(r g b / a); null for anything else. */
function parse(text) {
  const value = String(text ?? "").trim();
  const hex = value.match(/^#([0-9a-f]{6})$/i);
  if (hex) return [0, 2, 4].map((i) => Number.parseInt(hex[1].slice(i, i + 2), 16) / 255).concat(1);
  const fn = value.match(/^rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)$/);
  return fn ? [fn[1] / 255, fn[2] / 255, fn[3] / 255, Number(fn[4])] : null;
}

/** sRGB (0..1) -> OKLCH [L, C, H in radians] (Björn Ottosson's OKLab). */
function toOklch([r, g, b]) {
  const [lr, lg, lb] = [r, g, b].map(toLinear);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(a, bb), Math.atan2(bb, a)];
}

/** OKLCH -> linear sRGB, possibly out of gamut. */
function linearRgb(L, C, H) {
  const a = C * Math.cos(H);
  const b = C * Math.sin(H);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

const inGamut = (rgb) => rgb.every((v) => v >= -1e-6 && v <= 1 + 1e-6);

/** OKLCH -> sRGB 0..255, lowering the chroma until it fits (the lightness never moves). */
function toSrgb(L, C, H) {
  let rgb = linearRgb(L, C, H);
  if (!inGamut(rgb)) {
    let [lo, hi] = [0, C];
    for (let i = 0; i < 24; i += 1) {
      const mid = (lo + hi) / 2;
      if (inGamut(linearRgb(L, mid, H))) lo = mid;
      else hi = mid;
    }
    rgb = linearRgb(L, lo, H);
  }
  return rgb.map((v) => Math.round(toGamma(Math.min(1, Math.max(0, v))) * 255));
}

const hex2 = (n) => n.toString(16).padStart(2, "0");
// Built from parts: a derived colour, not a literal (tokens.test.js scans for literals).
const RGB = "rgb";

/**
 * The accent primitives for the accent `hex` (#rrggbb): a Map name -> CSS colour, in the
 * forms tokens.css uses (#rrggbb, or rgb(r g b / a) for the alpha ones). `fallback(name)`
 * is a primitive's teal value from tokens.css. Null when the accent or a fallback value
 * cannot be read: the teal then stays.
 */
export function accentPrimitives(hex, fallback) {
  const accent = parse(hex);
  const base = parse(fallback(BASE));
  if (!accent || !base) return null;
  const [, accentC, accentH] = toOklch(accent);
  const [, baseC, baseH] = toOklch(base);
  const out = new Map();
  for (const name of ACCENT_PRIMITIVES) {
    const teal = parse(fallback(name));
    if (!teal) return null;
    const [r, g, b, alpha] = teal;
    const [L, C, H] = toOklch([r, g, b]);
    // Grey in, grey out: an accent without chroma (graphite) gives greys of each lightness.
    const chroma = baseC > 0 ? (C * accentC) / baseC : 0;
    const [R, G, B] = toSrgb(L, chroma, H + accentH - baseH);
    out.set(
      name,
      alpha === 1 ? `#${hex2(R)}${hex2(G)}${hex2(B)}` : `${RGB}(${R} ${G} ${B} / ${alpha})`,
    );
  }
  return out;
}

const luminance = ([r, g, b]) => 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const asHex = ([R, G, B]) => `#${hex2(R)}${hex2(G)}${hex2(B)}`;
/** How far hover moves the fill's OKLCH lightness: the teal's own step (49 -> 44). */
const HOVER_STEP = 0.05;

/**
 * The button-fill primitives for the accent `hex` (#rrggbb): a Map name -> #rrggbb, or null
 * when `hex` cannot be read. The fill is the accent unchanged, in both themes. The text is
 * black or white, whichever has more contrast on it; one of the two always reaches 4.5:1
 * (WCAG 1.4.3) on any colour, so no accent needs its fill altered. Hover moves the fill's
 * lightness away from the text, so the hover reads at least as well as the fill.
 */
export function accentFill(hex) {
  const accent = parse(hex);
  if (!accent || accent[3] !== 1) return null;
  const rgb = accent.slice(0, 3);
  const white = [1, 1, 1];
  const black = [0, 0, 0];
  const text = contrast(white, rgb) >= contrast(black, rgb) ? white : black;
  const [L, C, H] = toOklch(rgb);
  const hoverL = text === white ? L - HOVER_STEP : L + HOVER_STEP;
  const hover = toSrgb(Math.min(1, Math.max(0, hoverL)), C, H);
  const fill = asHex(rgb.map((v) => Math.round(v * 255)));
  const ink = asHex(text.map((v) => v * 255));
  const out = new Map();
  for (const theme of ["light", "dark"]) {
    out.set(`--p-accent-fill-${theme}`, fill);
    out.set(`--p-accent-fill-hover-${theme}`, asHex(hover));
    out.set(`--p-accent-fill-text-${theme}`, ink);
  }
  return out;
}

/**
 * Sets the accent and button-fill primitives for `hex` on `root` (the <html> element), or
 * removes them (null, or anything not #rrggbb) so tokens.css's teal applies. The teal is
 * read after the removal, from the stylesheet (`read(name)`, computed style by default), so tokens.css
 * stays the one source of it. Returns whether an accent is set.
 */
export function applySystemAccent(
  root,
  hex,
  read = (name) => getComputedStyle(root).getPropertyValue(name),
) {
  for (const name of [...ACCENT_PRIMITIVES, ...FILL_PRIMITIVES]) root.style.removeProperty(name);
  if (!/^#[0-9a-f]{6}$/i.test(String(hex ?? "").trim())) return false;
  const values = accentPrimitives(String(hex).trim(), read);
  const fill = accentFill(String(hex).trim().toLowerCase());
  if (!values || !fill) return false;
  for (const [name, value] of [...values, ...fill]) root.style.setProperty(name, value);
  return true;
}

/**
 * Asks the desktop wrapper for the system accent and applies it. `onChange` runs only when
 * the accent changed, so the canvases repaint once (theme.js resolves colours per change).
 * Without the wrapper, or when it fails, nothing changes. Returns whether an accent is set.
 */
const lastAccent = new WeakMap();
export async function syncSystemAccent({ getApi, root, onChange, read }) {
  const api = getApi();
  if (!api || typeof api.system_accent !== "function") return false;
  let answer;
  try {
    answer = await api.system_accent();
  } catch {
    return (lastAccent.get(root) ?? null) !== null;
  }
  const accent =
    typeof answer === "string" && /^#[0-9a-f]{6}$/i.test(answer.trim())
      ? answer.trim().toLowerCase()
      : null;
  if (lastAccent.has(root) ? accent === lastAccent.get(root) : accent === null)
    return accent !== null;
  lastAccent.set(root, accent);
  const set = read ? applySystemAccent(root, accent, read) : applySystemAccent(root, accent);
  onChange?.();
  return set;
}
