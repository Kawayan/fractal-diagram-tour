import { palettes } from '../rendering/palettes.js';
import { el } from './elements.js';

export const automatic = 'auto';

const hex = (color) => `#${color.toString(16).padStart(6, '0')}`;
const gradient = ({ cycle }) => `linear-gradient(90deg, ${cycle.map(([position, color]) => `${hex(color)} ${(100 * position).toFixed(0)}%`).join(', ')})`;

// The palettes as strips of their gradients. The first choice takes the palette that suits
// each exhibit. onChange(choice) gets its index or `automatic`.
export function setupPalettePicker(root, onChange) {
  const swatch = (value, label) => {
    const input = el('input', { type: 'radio', name: 'palette', value });
    const strip = el('i');
    root.append(el('label', { class: 'swatch', 'data-palette': value }, input, strip, el('span', {}, label)));
    return { input, strip };
  };
  const auto = swatch(automatic, 'おまかせ');
  const inputs = palettes.map((palette, index) => {
    const { input, strip } = swatch(index, palette.label);
    strip.style.background = gradient(palette);
    return input;
  });
  root.addEventListener('change', ({ target }) => onChange(target.value === automatic ? automatic : Number(target.value)));
  return {
    // Marks the choice; `suited` is the palette that the present exhibit gets by itself.
    show(choice, suited) {
      (choice === automatic ? auto.input : inputs[choice]).checked = true;
      auto.strip.style.background = gradient(palettes[suited]);
      auto.input.setAttribute('aria-label', `おまかせ（${palettes[suited].label}）`);
    },
  };
}
