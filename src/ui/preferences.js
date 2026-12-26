const prefix = 'fractal-explorer:';

// What the browser remembers for the next visit. Storage can be missing, for example for a
// file opened from disk in some browsers; a value then lasts until the page is closed.
const values = new Map();

export function readPreference(key, fallback) {
  if (values.has(key)) return values.get(key);
  try {
    const text = localStorage.getItem(prefix + key);
    return text === null ? fallback : JSON.parse(text);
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
