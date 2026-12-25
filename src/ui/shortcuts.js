// The keys of the page: [keys, what they do, name of the command, argument]. Letters can
// be switched off, as they get in the way of some speech recognition software.
export const shortcuts = [
  [['←', '→', '↑', '↓'], '移動する（立体では回す）'],
  [['+', '−'], '拡大、縮小する'],
  [['0'], '最初の画面に戻る', 'reset'],
  [['1', '2', '3', '4'], '見どころへ移動する'],
  [['Space'], '動きを止める、続ける', 'pause'],
  [['A'], '自動ズーム（立体では回転）', 'auto'],
  [['T'], '見どころめぐり', 'grand-tour'],
  [['[', ']'], '前の図形、次の図形'],
  [['G'], '図形を選ぶ', 'catalogue'],
  [['P'], '次の配色', 'palette'],
  [['I'], '解説と設定を開く、閉じる', 'panel'],
  [['F'], '全画面', 'fullscreen'],
  [['S'], '画像を保存', 'save'],
  [['R'], '録画する、止める', 'record'],
  [['L'], 'リンクを共有', 'share'],
  [['?'], '使い方', 'help'],
];

const steps = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };

// Finds what a key asks for, or nothing: { command, value }, with
//   place   where the key also has a meaning on buttons and lists
//   sign    for a digit or a symbol
//   letter  for a letter
export function commandOf({ key, ctrlKey, metaKey, altKey, shiftKey, isComposing }) {
  if (ctrlKey || metaKey || altKey || isComposing) return undefined;
  if (steps[key]) return { command: 'move', value: steps[key], place: true, far: shiftKey };
  if (key === '+' || key === '=' || key === ';') return { command: 'zoom', value: 1, sign: true };
  if (key === '-' || key === '−' || key === '_') return { command: 'zoom', value: -1, sign: true };
  if (key === ' ') return { command: 'pause', place: true };
  if (/^[1-9]$/.test(key)) return { command: 'sight', value: Number(key) - 1, sign: true };
  if (key === '[' || key === ']') return { command: key === '[' ? 'previous' : 'next', sign: true };
  if (key === '?' || key === '0') return { command: key === '0' ? 'reset' : 'help', sign: true };
  const letter = key.length === 1 && key.toUpperCase();
  const found = letter && shortcuts.find(([keys, , command]) => command && keys.length === 1 && keys[0] === letter);
  return found ? { command: found[2], letter: true } : undefined;
}
