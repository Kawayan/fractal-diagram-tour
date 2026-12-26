import { checkField, el } from './elements.js';
import { shortcuts } from './shortcuts.js';

export const version = '1.7.0';
const project = 'https://github.com/Kawayan/fractal-diagram-tour';

const touch = [
  ['1本指で動かす', '図を移動する（立体では回す）'],
  ['2本指を広げる、狭める', '拡大、縮小する'],
  ['2回たたく', 'その場所を拡大する'],
  ['2回たたき、指を離さず上下に動かす', '片手で拡大、縮小する'],
  ['2本指でたたく', '縮小する'],
  ['倍率の目盛りをはじく', '続けて拡大、縮小する'],
];
const mouse = [
  ['ホイール', 'ポインターの場所を拡大、縮小する'],
  ['ドラッグ', '図を移動する（立体では回す）'],
  ['ダブルクリック', 'その場所を拡大する（Shiftを押すと縮小）'],
  ['倍率の目盛りをドラッグ', '倍率を変える。はじくと続けて動く'],
];

const list = (rows) => el('dl', {}, ...rows.flatMap(([term, text]) => [el('dt', {}, ...[term].flat()), el('dd', {}, text)]));

// Fills the page about the use of the app. `letters` tells whether the letter keys work.
export function fillHelp(root, { letters, onLetters }) {
  const coarse = matchMedia('(hover: none) and (pointer: coarse)').matches;
  const pointer = [el('h3', {}, 'マウス'), list(mouse)], fingers = [el('h3', {}, 'タッチ'), list(touch)];
  root.replaceChildren(
    ...(coarse ? [...fingers, ...pointer] : [...pointer, ...fingers]),
    el('h3', {}, 'キーボード'),
    list(shortcuts.map(([keys, text]) => [keys.flatMap((key, index) => index ? [' ', el('kbd', {}, key)] : [el('kbd', {}, key)]), text])),
    checkField({ id: 'letter-keys', label: 'AからZのキーでも操作する', checked: letters, onChange: onLetters }).element,
    el('p', { class: 'hint' }, '外すと、数字と記号のキーも、図を選んでいる間だけ働きます。'),
    el('h3', {}, '目盛りの横の言葉'),
    el('p', {}, '最初の画面の図を幅30cmとしたとき、いまの倍率では図全体がどれほどの大きさになるかを表します。'),
    el('p', { class: 'about' }, `フラクタル探索室 v${version}。図形はすべて、この端末の中で計算しています。`,
      el('a', { href: project, target: '_blank', rel: 'noopener' }, 'ソースコードと説明（GitHub）')),
  );
}
