// Builds the elements of the settings, so that every exhibit gets controls that look and
// behave the same.

export function el(tag, attributes = {}, ...children) {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (value === undefined || value === false) continue;
    if (name === 'class') element.className = value;
    else if (name.startsWith('on')) element.addEventListener(name.slice(2), value);
    else element.setAttribute(name, value === true ? '' : value);
  }
  element.append(...children.filter((child) => child !== undefined && child !== false));
  return element;
}

// Safari has checkVisibility() from 17.4 on.
export const isShown = (element) => element.checkVisibility?.() ?? element.getClientRects().length > 0;

export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('aria-hidden', 'true');
  setIcon(svg, name);
  return svg;
}

export function setIcon(svg, name) {
  if (svg.dataset.icon === name) return;
  svg.dataset.icon = name;
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.replaceChildren(use);
}

// Changes text only where it differs, so that an animation does not lay out the page anew
// and a screen reader is not told the same thing twice.
export function setText(element, text) {
  if (element.textContent !== text) element.textContent = text;
}

// Moves the focus to the first of some elements that can take it.
export function focusOn(...elements) {
  for (const element of elements) {
    element?.focus({ preventScroll: true });
    if (element && document.activeElement === element) return;
  }
}

// Tells the style sheet how far the thumb of a slider is, from 0 to 1, and keeps a finger that scrolls the page
// from moving it: the browser cancels the pointer once it recognizes the scroll.
export function setupRange(input) {
  let before;
  const fill = () => {
    const { min, max, value } = input;
    input.style.setProperty('--share', String((value - min) / (max - min || 1)));
  };
  input.addEventListener('input', fill);
  input.addEventListener('pointerdown', () => { before = input.value; }, true);
  input.addEventListener('pointercancel', () => {
    if (before === undefined || input.value === before) return;
    input.value = before;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  fill();
  return fill;
}

// A slider with its name and value. format() gives the value as text.
export function rangeField({ id, label, min, max, step = 1, value, format = String, onInput }) {
  const input = el('input', { id, type: 'range', min, max, step });
  const output = el('output', { for: id, 'aria-hidden': 'true' });
  // Without `for`, the label would belong to the output, the first element that can have one.
  const element = el('label', { class: 'field', for: id }, el('span', {}, label), output, input);
  const fill = setupRange(input);
  const field = {
    element,
    input,
    set(next) {
      if (Number(input.value) !== next) input.value = String(next);
      setText(output, format(next));
      input.setAttribute('aria-valuetext', format(next));
      fill();
    },
    limit(lowest, highest) {
      input.min = lowest;
      input.max = highest;
      fill();
    },
    rename(text) {
      setText(element.firstChild, text);
    },
  };
  input.addEventListener('input', () => {
    setText(output, format(input.valueAsNumber));
    input.setAttribute('aria-valuetext', format(input.valueAsNumber));
    onInput(input.valueAsNumber);
  });
  field.set(value ?? min);
  return field;
}

// A choice between named values: side by side when they are few and short, else a menu.
export function choiceField({ id, label, choices, value, onChange, menu }) {
  const entries = Object.entries(choices);
  const short = entries.length <= 4 && entries.reduce((sum, [, text]) => sum + text.length + 1.6, 0) <= 22;
  if (menu ?? !short) {
    const select = el('select', { id }, ...entries.map(([key, text]) => new Option(text, key)));
    const rare = {};
    let listed = choices;
    const element = el('label', { class: 'field' }, el('span', {}, label), select);
    select.addEventListener('change', () => onChange(Number(select.value)));
    const field = {
      element,
      input: select,
      set(next) { select.value = String(next); },
      setChoices(next) {
        if (next === listed) return;
        listed = next;
        select.replaceChildren(...Object.entries(next).map(([key, text]) => new Option(text, key)));
      },
      // The last choice, if it is only to be listed while it is the present one. Safari
      // lists options that are hidden, so it is taken out.
      hide(key, hidden) {
        rare[key] ??= select.querySelector(`[value="${key}"]`);
        if (hidden) rare[key].remove();
        else select.append(rare[key]);
      },
    };
    field.set(value);
    return field;
  }
  const inputs = entries.map(([key]) => el('input', { type: 'radio', name: id, value: key, id: `${id}-${key}` }));
  const element = el('div', { class: 'field', role: 'radiogroup', 'aria-labelledby': `${id}-label` },
    el('span', { id: `${id}-label` }, label),
    el('div', { class: 'choices' }, ...entries.map(([, text], index) => el('label', {}, inputs[index], el('span', {}, text)))));
  element.addEventListener('change', (event) => onChange(Number(event.target.value)));
  const field = {
    element,
    input: inputs[0],
    set(next) { for (const input of inputs) input.checked = input.value === String(next); },
  };
  field.set(value);
  return field;
}

export function checkField({ id, label, checked, onChange }) {
  const input = el('input', { id, type: 'checkbox' });
  input.checked = Boolean(checked);
  input.addEventListener('change', () => onChange(input.checked));
  return { element: el('label', { class: 'check' }, input, label), input, set(value) { input.checked = Boolean(value); } };
}

export function actionButton({ action, label, icon: name, pressed, onClick, plain, round }) {
  const button = el('button', {
    type: 'button', class: round ? 'round' : plain ? 'button plain' : 'button', 'data-action': action,
    'aria-pressed': pressed === undefined ? undefined : String(pressed), 'aria-label': round ? label : undefined,
  }, name && icon(name), !round && el('span', {}, label));
  button.addEventListener('click', onClick);
  return button;
}

// A slider for a course of time with a round button that plays it. `labels` name the
// button at rest and while playing.
export function playerField({ action, labels, onToggle, ...range }) {
  const field = rangeField(range);
  const button = actionButton({ action, label: labels[0], icon: 'play', round: true, onClick: onToggle });
  return {
    ...field,
    button,
    element: el('div', { class: 'player' }, button, field.element),
    setPlaying(playing) {
      button.setAttribute('aria-label', labels[playing ? 1 : 0]);
      setIcon(button.firstChild, playing ? 'pause' : 'play');
    },
  };
}
