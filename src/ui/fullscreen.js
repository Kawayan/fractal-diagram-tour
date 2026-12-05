// Uses the Fullscreen API where it is available and expands the stage with CSS elsewhere.
export function setupFullscreen(stage, button) {
  const root = document.documentElement;
  const expanded = () => root.classList.contains('explorer-fullscreen');
  const native = () => document.fullscreenElement === stage;
  let pending = false;
  let previousScrollY = 0;

  function updateButton() {
    button.textContent = native() || expanded() ? '全画面を終了' : '全画面';
  }

  function setExpanded(value) {
    if (value) previousScrollY = window.scrollY;
    root.classList.toggle('explorer-fullscreen', value);
    if (!value) window.scrollTo(0, previousScrollY);
    updateButton();
    button.focus({ preventScroll: true });
  }

  button.onclick = async () => {
    if (pending) return;
    pending = true;
    try {
      if (native()) {
        await document.exitFullscreen();
      } else if (expanded()) {
        setExpanded(false);
      } else if (stage.requestFullscreen) {
        try {
          await stage.requestFullscreen();
        } catch {
          setExpanded(true);
        }
      } else {
        setExpanded(true);
      }
    } finally {
      pending = false;
    }
  };

  document.addEventListener('fullscreenchange', updateButton);
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !expanded()) return;
    event.preventDefault();
    setExpanded(false);
  });
}
