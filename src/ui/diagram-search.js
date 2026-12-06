// Folds width, case and katakana to hiragana, so 「こっほ」 finds コッホ雪片 and "KOCH" finds Koch.
export function normalizeQuery(text) {
  return text.normalize('NFKC').toLowerCase()
    .replace(/[ァ-ヶ]/g, (kana) => String.fromCharCode(kana.charCodeAt(0) - 0x60))
    .replace(/\s+/g, ' ').trim();
}

// An exhibit matches when its Japanese or English name contains every word of the query.
export function matchesQuery({ label, english }, query) {
  const words = normalizeQuery(query).split(' ').filter(Boolean);
  const names = normalizeQuery(`${label} ${english}`);
  return words.every((word) => names.includes(word));
}

export const recentLimit = 6;

// Puts the exhibit first in the recently viewed list, without repeats.
export function rememberRecent(recent, name, limit = recentLimit) {
  return [name, ...recent.filter((other) => other !== name)].slice(0, limit);
}
