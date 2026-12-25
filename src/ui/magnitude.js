// Puts magnifications into words. A deep zoom passes all the names that Japanese has for
// large numbers, one for each factor of 10,000, up to 10^68.
export const numberNames = ['万', '億', '兆', '京', '垓', '秭', '穣', '溝', '澗', '正', '載', '極',
  '恒河沙', '阿僧祇', '那由他', '不可思議', '無量大数'].map((name, index) => ({ name, power: 4 * (index + 1) }));

export const levelsPerDecade = Math.log2(10);
const format = (value, digits) => value.toLocaleString('ja-JP', { maximumSignificantDigits: digits });

const superscripts = '⁰¹²³⁴⁵⁶⁷⁸⁹';
export const superscript = (number) => String(number)
  .replace('-', '⁻').replace(/\d/g, (digit) => superscripts[digit]);

// The magnification at a zoom level as a number and its unit: ['1,448', '倍'],
// ['127', '穣倍'], ['1.07', '×10³⁰¹倍'].
export function magnificationParts(zoom) {
  const power = zoom / levelsPerDecade;
  if (power < -1) {
    const [number, unit] = magnificationParts(-zoom);
    return [`1/${number}`, unit];
  }
  const last = numberNames.at(-1);
  if (power >= last.power + 4) {
    const whole = Math.floor(power + 1e-12);
    return [(10 ** (power - whole)).toFixed(2), `×10${superscript(whole)}倍`];
  }
  let index = Math.floor(power / 4) - 1;
  const mantissaOf = (index) => 10 ** (power - (index < 0 ? 0 : numberNames[index].power));
  // Rounding 9999.6 up would need the next name.
  if (mantissaOf(index) >= 9999.5 && index < numberNames.length - 1) index++;
  const mantissa = mantissaOf(index);
  return [format(mantissa, mantissa < 999.5 ? mantissa < 10 ? 2 : 3 : 4), `${index < 0 ? '' : numberNames[index].name}倍`];
}

// `start` is the zoom level that counts as the actual size.
export const magnification = (zoom, start = 0) => magnificationParts(zoom - start).join('');

// Things to compare the whole figure with, had the first view been as wide as a sheet of
// paper: [meters, name].
const paperWidth = 0.3;
const sizes = [
  [1.7, '人の背丈'], [12, 'バスの長さ'], [50, '50メートルプール'], [333, '東京タワーの高さ'], [634, '東京スカイツリーの高さ'],
  [3776, '富士山の高さ'], [4.2195e4, 'フルマラソンの距離'], [4.0e5, '東京から大阪までの距離'], [3e6, '日本列島の長さ'],
  [1.2742e7, '地球の直径'], [1.4298e8, '木星の直径'], [3.844e8, '月までの距離'], [1.3927e9, '太陽の直径'],
  [1.496e11, '太陽までの距離'], [9.0e12, '海王星の軌道の直径'], [9.4607e15, '1光年'], [4.0e16, '隣の恒星までの距離'],
  [9.5e20, '天の川銀河の直径'], [2.4e22, 'アンドロメダ銀河までの距離'], [8.8e26, '観測できる宇宙の直径'],
];

// Says how large the whole figure would be, once that is worth saying: 「地球の直径の1.2倍」.
export function sizeComparison(zoom) {
  const meters = Math.log10(paperWidth) + zoom / levelsPerDecade;
  if (meters < Math.log10(sizes[0][0])) return '';
  let nearest = sizes[0];
  for (const size of sizes) if (Math.log10(size[0]) <= meters + 0.05) nearest = size;
  const power = meters - Math.log10(nearest[0]);
  if (power < 0.05) return `${nearest[1]}くらい`;
  return `${nearest[1]}の${magnification(power * levelsPerDecade)}`;
}

// The name of a power of ten on the ruler, given for every fourth one.
export function rulerName(decade) {
  if (decade === 0) return '1';
  const { name } = numberNames[Math.abs(decade) / 4 - 1] ?? {};
  const label = name ?? `10${superscript(Math.abs(decade))}`;
  return decade < 0 ? `1/${label}` : label;
}
