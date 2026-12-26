// Keeps the address of the page in step with the picture, so that it survives a reload and
// can be bookmarked, and the browser's Back button returns to the last exhibit.
//   describe()     returns the hash of the present view, or nothing if it has none
//   restore(hash)  shows the view of a hash that was entered or gone back to
export function createAddress({ describe, restore, delay = 500, page = window }) {
  const { history, location } = page;
  let timer;
  let entry = 'replaceState';

  function write() {
    halt();
    const hash = describe();
    if (!hash || hash === location.hash) return;
    try {
      history[entry](null, '', hash);
    } catch {
      // Some browsers forbid it for files on disk, or when it happens too often.
    }
    entry = 'replaceState';
  }

  function halt() {
    page.clearTimeout(timer);
    timer = undefined;
  }

  // Comes some time before the other one. A write in between would change the entry of the past.
  page.addEventListener('popstate', halt);
  page.addEventListener('hashchange', () => {
    halt();
    entry = 'replaceState';
    restore(location.hash);
  });
  page.addEventListener('pagehide', () => {
    if (timer !== undefined) write();
  });

  return {
    // The view has changed. The address follows a little later, also while the view goes on
    // moving, but no more than twice a second, as browsers limit how often it may change.
    update() {
      timer ??= page.setTimeout(write, delay);
    },
    // Another exhibit takes the place of the present one, which stays in the history.
    leave() {
      if (entry === 'replaceState') write();
      entry = 'pushState';
    },
  };
}
