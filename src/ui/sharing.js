const publicAddress = 'https://kawayan.github.io/fractal-diagram-tour/';

// The dialog with the link to the present picture.
//   describe()  returns { title, hash }, without a hash where the view is too deep for a link
export function setupSharing(dialog, describe) {
  const input = dialog.querySelector('#share-link input');
  const copy = dialog.querySelector('[data-action="copy"]');
  const send = dialog.querySelector('[data-action="send"]');
  const status = dialog.querySelector('#share-status');
  let title;

  // Selecting scrolls to the end, but a link is known by its beginning.
  function selectLink() {
    input.focus();
    input.select();
    input.scrollLeft = 0;
  }

  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(input.value);
      status.textContent = 'リンクをコピーしました。';
    } catch {
      selectLink();
      status.textContent = 'ここからはコピーできません。選択したリンクを、キーボードかメニューでコピーしてください。';
    }
  });
  send.addEventListener('click', async () => {
    try {
      await navigator.share({ title, url: input.value });
      dialog.close();
    } catch (error) {
      if (error.name !== 'AbortError') status.textContent = 'ほかのアプリを開けませんでした。リンクをコピーしてください。';
    }
  });

  return {
    open() {
      const { title: name, hash } = describe();
      // A copy on disk is only on this computer, so its links lead to the public page.
      const url = new URL(location.protocol === 'file:' ? publicAddress : location.href);
      url.search = '';
      url.hash = hash ?? '';
      title = name;
      input.value = url.href;
      input.disabled = copy.disabled = !hash;
      send.hidden = !hash || !navigator.canShare?.({ title, url: url.href });
      status.textContent = hash ? '' : 'この倍率の構図は、桁数が多すぎてリンクにできません。';
      dialog.showModal();
      if (hash) selectLink();
    },
  };
}
