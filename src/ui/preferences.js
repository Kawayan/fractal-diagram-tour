const prefix = 'fractal-explorer:';

// What the browser remembers for the next visit. Storage can be missing, for example for a
// file opened from disk in some browsers; a value then lasts until the page is closed.
const values = new Map();

// Stored lists contain exhibit names or hint identifiers.
export function readPreference(key, fallback, valid = (value) => Array.isArray(fallback)
  ? Array.isArray(value) && value.every((entry) => typeof entry === 'string')
  : typeof value === typeof fallback) {
  if (values.has(key)) return values.get(key);
  try {
    const text = localStorage.getItem(prefix + key);
    const value = text === null ? undefined : JSON.parse(text);
    return valid(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

export function writePreference(key, value) {
  values.set(key, value);
  try {
    localStorage.setItem(prefix + key, JSON.stringify(value));
  } catch {
    // It stays in `values`.
  }
}
