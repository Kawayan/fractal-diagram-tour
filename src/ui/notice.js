import { el } from './elements.js';

const actionTime = 20000; // ms for which a notice with something to press stays
const patience = 2000; // ms more while someone is about to press it

// A line of text over the picture that goes away by itself. notify() replaces the last one,
// and returns a function that takes away this one, if it is still there:
//   time    ms until it goes away, or 0 to keep it until dismiss()
//   action  { label, onClick } or { label, href, download } for a link behind the text
// onLost() is called when the focus was on what has gone away.
export function setupNotice(element, onLost) {
  let timer = 0;
  let present;
  let standing; // the notice without an end, which comes back after a passing one

  function dismiss() {
    clearTimeout(timer);
    present = standing = undefined;
    const focused = element.contains(document.activeElement);
    element.classList.remove('shown');
    if (focused) onLost();
  }

  function end() {
    if (!standing || standing.own === present) return dismiss();
    const focused = element.contains(document.activeElement);
    show(standing);
    if (focused) onLost();
  }

  function expire() {
    if (element.matches(':hover, :focus-within')) timer = setTimeout(expire, patience);
    else end();
  }

  function show({ text, action, time, own }) {
    clearTimeout(timer);
    element.replaceChildren(text);
    if (action) {
      const { label, onClick, ...link } = action;
      element.append(' ', onClick
        ? el('button', { type: 'button', class: 'link-button', onclick: () => { end(); onClick(); } }, label)
        : el('a', link, label));
    }
    element.classList.add('shown');
    if (time) timer = setTimeout(expire, time);
    present = own;
  }

  function notify(text, { action, time = action ? actionTime : 5000 } = {}) {
    const own = {}, entry = { text, action, time, own };
    if (!time) standing = entry;
    show(entry);
    return () => {
      if (present === own) end();
    };
  }

  return { notify, dismiss, get shown() { return element.classList.contains('shown'); } };
}
