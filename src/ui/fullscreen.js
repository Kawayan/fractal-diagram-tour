const idleTime = 3000; // ms without input until the controls disappear

// Safari on an iPad takes a drag downwards as the wish to leave the full screen.
const dragsLeave = 'ongesturestart' in window && navigator.maxTouchPoints > 1;

// Shows the room with nothing but the picture, by the Fullscreen API where it is of use
// and within the page elsewhere. The controls come back with any movement.
export function setupFullscreen(room, button, onChange) {
  let timer = 0;
  let pending = false;
  const native = () => document.fullscreenElement === room;
  const immersed = () => room.classList.contains('immersed');

  function wake() {
    clearTimeout(timer);
    room.classList.remove('asleep');
    if (!immersed()) return;
    timer = setTimeout(() => {
      // Someone who works with the keyboard has to see where the focus is.
      const focused = document.activeElement?.closest('.rail, .gauge, .tour-bar');
      if (document.querySelector('dialog[open], .tools.open') || focused?.querySelector(':focus-visible')) wake();
      else room.classList.add('asleep');
    }, idleTime);
  }

  function setImmersed(value) {
    if (immersed() === value) return;
    room.classList.toggle('immersed', value);
    button.toggleAttribute('data-on', value);
    button.querySelector('use').setAttribute('href', value ? '#i-unfull' : '#i-full');
    button.querySelector('span').textContent = value ? '全画面を終了' : '全画面';
    wake();
    onChange(value);
  }

  async function toggle() {
    if (pending) return;
    pending = true;
    try {
      if (native()) await document.exitFullscreen();
      else if (immersed()) setImmersed(false);
      else {
        try {
          if (!dragsLeave) await room.requestFullscreen({ navigationUI: 'hide' });
        } catch {
          // Without the API, as on an iPhone, or where a page around this one forbids it.
        }
        setImmersed(true);
      }
    } finally {
      pending = false;
    }
  }

  document.addEventListener('fullscreenchange', () => {
    if (!native()) setImmersed(false);
  });
  for (const type of ['pointermove', 'pointerdown', 'keydown', 'wheel', 'focusin']) {
    room.addEventListener(type, () => {
      if (immersed()) wake();
    }, { passive: true, capture: true });
  }
  return {
    toggle,
    // Leaves the view that needs no API; the browser itself ends the other one.
    leave() {
      if (!immersed() || native()) return false;
      setImmersed(false);
      return true;
    },
    get active() { return immersed(); },
  };
}
