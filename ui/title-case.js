// Title Case for the Mac's English menu bar (Selkeä, Mac section; Apple Style Guide,
// "title-style capitalization"). Names are stored in sentence case; native-menu.js shows
// them this way when the language is English. Everything else keeps sentence case.

/**
 * Words that stay lower case inside a name: articles, coordinating conjunctions and
 * prepositions of four letters or fewer. Particles of a phrasal verb (up, out, off, over,
 * down) are left out on purpose: in a menu they nearly always finish a verb ("Back Up",
 * "Zoom Out", "Start Over"), and Apple capitalises them there.
 */
const MINOR = new Set([
  "a",
  "an",
  "the",
  "and",
  "but",
  "or",
  "nor",
  "for",
  "as",
  "at",
  "by",
  "in",
  "of",
  "on",
  "to",
  "vs",
  "vs.",
  "from",
  "into",
  "onto",
  "with",
  "via",
  "per",
]);

/** A word that ends a phrase: the next word starts afresh, as the first word does. */
const PHRASE_END = /[:·]$/;
const NUMBER = /^[\d.,×]+$/;

/** In this name "in" means the in point (it is paired with out), not the preposition. */
const IN_POINT = /\bin(?=[-/]|\s+points?\b)|\bout\b/i;

function capitalise(part) {
  const m = part.match(/^([^\p{L}]*)(\p{L})(.*)$/u);
  return m ? `${m[1]}${m[2].toUpperCase()}${m[3]}` : part;
}

/** `text` in Title Case. Words that already hold a capital (SRT, dB, iCloud) stay. */
export function titleCase(text) {
  const words = String(text ?? "").split(" ");
  const last = words.length - 1;
  const inIsPoint = IN_POINT.test(String(text ?? ""));
  return words
    .map((word, i) => {
      const prev = i > 0 ? words[i - 1] : "";
      const next = i < last ? words[i + 1] : "";
      if (NUMBER.test(prev)) return word; // a unit: 1 s, 10 ms, 2 min
      // A slash between spaced words joins them: "on / off" is a pair of equals.
      const paired = prev === "/" || next === "/";
      const starts = i === 0 || PHRASE_END.test(prev);
      return word
        .split(/([-/])/)
        .map((part, j, parts) => {
          if (part === "-" || part === "/" || !/\p{L}/u.test(part)) return part;
          if (/\p{Lu}/u.test(part)) return part; // already capitalised, or an acronym
          const bare = part.toLowerCase().replace(/^[^\p{L}]+|[^\p{L}.]+$/gu, "");
          const compound = parts.length > 1;
          const point = bare === "in" && inIsPoint;
          const edge = (starts && j === 0) || (i === last && j === parts.length - 1);
          if (MINOR.has(bare) && !edge && !compound && !paired && !point) return part;
          return capitalise(part);
        })
        .join("");
    })
    .join(" ");
}
