import { drawStill, mountOf, mountStill } from '../rendering/still.js';
import { palettes } from '../rendering/palettes.js';
import { el } from './elements.js';
import { readPreference, writePreference } from './preferences.js';
import { themeOf } from './theme.js';

const largest = 3840; // the longest side of a picture that is as large as the screen

const sizes = {
  screen: { label: 'いまの表示と同じ' },
  hd: { label: 'フルHD', width: 1920, height: 1080 },
  uhd: { label: '4K', width: 3840, height: 2160 },
  phone: { label: 'スマートフォンの壁紙', width: 1290, height: 2796 },
  square: { label: '正方形', width: 2160, height: 2160 },
};

// Offers a file for download. Returns its address, which is good for a minute.
export function download(blob, name) {
  const href = URL.createObjectURL(blob);
  el('a', { href, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(href), 60000);
  return href;
}

// Saves the picture that was on the stage when the dialog opened as PNG. It is drawn anew
// for the chosen size.
//   describe()   returns { name, title, subtitle, note, view, palette, options, width, height }
//                of the present picture, with the size of the stage in CSS pixels, and `failed`
//                if it cannot be drawn
//   notify(text) says that the file is ready
export function setupSaving(dialog, { describe, notify }) {
  const form = dialog.querySelector('form');
  const fieldset = dialog.querySelector('#save-sizes');
  const caption = dialog.querySelector('#save-caption');
  const status = dialog.querySelector('#save-status');
  const button = dialog.querySelector('[data-action="save-picture"]');
  let work; // the AbortController of the picture being saved
  let present;

  const inputs = Object.entries(sizes).map(([key, { label }]) => {
    const input = el('input', { type: 'radio', name: 'size', value: key });
    fieldset.append(el('label', {}, input, label, el('small')));
    return input;
  });

  // The size of the picture in pixels and the CSS pixels that it stands for.
  function measure(key) {
    const { width, height } = present;
    if (key !== 'screen') {
      const size = sizes[key];
      // Lines and dots keep their weight relative to the picture on a screen.
      const ratio = Math.min(size.width, size.height) / (size.width === size.height ? 900 : 800);
      return { ...size, ratio };
    }
    const ratio = Math.min(Math.max(window.devicePixelRatio || 1, 1), largest / Math.max(width, height));
    return { width: Math.round(width * ratio), height: Math.round(height * ratio), ratio };
  }

  function open() {
    present = describe();
    const chosen = readPreference('save-size', 'screen');
    for (const input of inputs) {
      const { width, height } = measure(input.value);
      input.checked = input.value === chosen;
      input.parentElement.lastChild.textContent = `${width} × ${height}`;
    }
    if (!inputs.some(({ checked }) => checked)) inputs[0].checked = true;
    caption.checked = readPreference('save-caption', false);
    status.textContent = '';
    dialog.showModal();
    inputs.find(({ checked }) => checked).focus();
  }

  async function save() {
    if (work) return;
    const { value } = inputs.find(({ checked }) => checked);
    writePreference('save-size', value);
    writePreference('save-caption', caption.checked);
    const { name, title, subtitle, note, view, palette, options } = present;
    const { width, height, ratio } = measure(value), mount = caption.checked ? mountOf(width, height) : { width, height };
    const { signal } = work = new AbortController();
    // A disabled button would lose the focus.
    button.setAttribute('aria-disabled', 'true');
    status.textContent = '描いています…';
    try {
      // Clusters one below the other stay so, even when the margins leave a picture that is wider
      // than high.
      const kept = value === 'screen' && options?.compare ? { ...options, columns: present.width >= present.height } : options;
      let canvas = await drawStill(name, view, palette, kept, {
        width: mount.width / ratio, height: mount.height / ratio, ratio, signal,
        onProgress(share) {
          if (share && !signal.aborted) status.textContent = `描いています… ${Math.round(100 * share)}%`;
        },
      });
      if (mount.foot) {
        const { fontFamily } = getComputedStyle(dialog.querySelector('h2'));
        const latin = getComputedStyle(document.documentElement).getPropertyValue('--latin');
        canvas = mountStill(canvas, mount, { title, subtitle, note, theme: themeOf(palettes[palette]), fonts: { mincho: fontFamily, latin } });
      }
      const blob = await new Promise((resolve) => { canvas.toBlob(resolve, 'image/png'); });
      signal.throwIfAborted();
      if (!blob) throw new Error('The browser could not encode the picture');
      download(blob, `${name}-${canvas.width}x${canvas.height}.png`);
      release();
      dialog.close();
      notify('PNGのダウンロードを始めました。');
    } catch (error) {
      if (signal.aborted) return;
      console.error(error);
      status.textContent = present.failed ? 'この図形を描けないため、保存できません。'
        : '保存できませんでした。もう一度試すか、小さい大きさを選んでください。';
      release();
    }
  }

  function release() {
    work = undefined;
    button.removeAttribute('aria-disabled');
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    save();
  });
  dialog.addEventListener('close', () => {
    work?.abort();
    release();
  });
  return { open };
}
