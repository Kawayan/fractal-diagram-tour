// The dialogs of the page close by their button, by the Escape key and by a click beside
// them. Their opener gets the focus back from the browser.
export function setupDialogs() {
  for (const dialog of document.querySelectorAll('dialog')) {
    let beside = false;
    dialog.addEventListener('pointerdown', (event) => { beside = event.target === dialog && !inside(dialog, event); });
    dialog.addEventListener('click', (event) => {
      if (event.target.closest('[data-close]') || (beside && event.target === dialog && !inside(dialog, event))) dialog.close();
    });
  }
}

function inside(dialog, { clientX, clientY }) {
  const { left, right, top, bottom } = dialog.getBoundingClientRect();
  return clientX >= left && clientX <= right && clientY >= top && clientY <= bottom;
}

export const dialogOpen = () => Boolean(document.querySelector('dialog[open]'));
