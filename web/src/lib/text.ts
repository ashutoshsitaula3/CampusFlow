/**
 * Lower-cases, strips accents and punctuation, and collapses spaces, so "Café, Hall #2" and "cafe hall 2" compare equal.
 * Accents are removed before punctuation: NFKD splits "é" into "e" plus a combining mark, and that mark must vanish
 * instead of becoming a word break.
 */
export function normalizeText(s: string): string {
  return s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Identifier-safe form of a name: "École Hall" becomes "ecole-hall". */
export function slugify(s: string): string {
  return normalizeText(s).replace(/ /g, '-');
}
