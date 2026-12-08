/**
 * Deterministic text normalisation for matching: tokens, synonyms, colour
 * names and set similarity. Pure module.
 */
const STOPWORDS = new Set(
  "a an the and or of in on at to for with from by near my is was it its this that there has have had i me we our your one some very left right inside outside next floor room area block side".split(
    " ",
  ),
);

const SYNONYMS: Record<string, string> = {
  gray: "grey",
  colour: "color",
  bag: "bag",
  backpack: "bag",
  rucksack: "bag",
  schoolbag: "bag",
  handbag: "bag",
  purse: "wallet",
  billfold: "wallet",
  phone: "phone",
  mobile: "phone",
  smartphone: "phone",
  cellphone: "phone",
  iphone: "phone",
  earphones: "earbuds",
  earphone: "earbuds",
  headphones: "earbuds",
  airpods: "earbuds",
  specs: "glasses",
  spectacles: "glasses",
  eyeglasses: "glasses",
  bottle: "bottle",
  flask: "bottle",
  canteen: "cafeteria",
  cafe: "cafeteria",
  mess: "cafeteria",
  lib: "library",
  laboratory: "lab",
  hall: "hall",
  auditorium: "auditorium",
  key: "key",
  keychain: "keychain",
  keyring: "keychain",
  lanyard: "lanyard",
  notebook: "notebook",
  laptop: "laptop",
  notebookcomputer: "laptop",
  macbook: "laptop",
};

const COLOUR_SYNONYMS: Record<string, string> = {
  gray: "grey",
  silver: "grey",
  charcoal: "grey",
  navy: "blue",
  "dark blue": "blue",
  "light blue": "blue",
  sky: "blue",
  teal: "green",
  olive: "green",
  maroon: "red",
  burgundy: "red",
  crimson: "red",
  beige: "brown",
  tan: "brown",
  cream: "white",
  ivory: "white",
  "off-white": "white",
  gold: "yellow",
  golden: "yellow",
  violet: "purple",
  lavender: "purple",
  pink: "pink",
  rose: "pink",
};

export function stem(token: string): string {
  if (token.length > 4 && token.endsWith("es") && !token.endsWith("ses")) return token.slice(0, -2);
  if (token.length > 3 && token.endsWith("s") && !token.endsWith("ss")) return token.slice(0, -1);
  return token;
}

export function tokens(text: string | null | undefined): Set<string> {
  const out = new Set<string>();
  if (!text) return out;
  for (const raw of text.toLowerCase().split(/[^a-z0-9]+/)) {
    if (raw.length < 2 || STOPWORDS.has(raw)) continue;
    const t = SYNONYMS[raw] ?? stem(raw);
    out.add(SYNONYMS[t] ?? t);
  }
  return out;
}

export function intersection(a: Set<string>, b: Set<string>): string[] {
  return [...a].filter((t) => b.has(t)).sort();
}

/** Ochiai / set-cosine similarity: |A∩B| / sqrt(|A|·|B|). Robust to different lengths. */
export function setCosine(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  return intersection(a, b).length / Math.sqrt(a.size * b.size);
}

export function colourSet(colours: string[]): Set<string> {
  const out = new Set<string>();
  for (const c of colours) {
    const lower = c.toLowerCase().trim();
    if (!lower || lower === "unknown") continue;
    if (COLOUR_SYNONYMS[lower]) {
      out.add(COLOUR_SYNONYMS[lower]);
      continue;
    }
    for (const word of lower.split(/[^a-z]+/)) {
      if (!word || word === "and" || word === "dark" || word === "light") continue;
      out.add(COLOUR_SYNONYMS[word] ?? word);
    }
  }
  return out;
}

export function known(value: string | null | undefined): string | null {
  const v = value?.trim().toLowerCase();
  return v && v !== "unknown" && v !== "n/a" && v !== "none" ? v : null;
}

export const round2 = (n: number) => Math.round(n * 100) / 100;
