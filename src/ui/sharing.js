import { diagrams } from '../diagrams/diagram-catalog.js';
import { palettes } from '../rendering/palettes.js';
import { decodeSharedView, encodeSharedView } from '../view/shared-view.js';

// The share link and the PNG download.
//   sharedView()  returns [diagram, palette, view, options] of the current view
//   pngSurface()  returns the canvas to save, or nothing while its drawing is not ready
export function setupSharing({ sharedView, pngSurface }) {
  const shareButton = document.querySelector('[data-action="share"]');
  const shareLink = document.querySelector('#share-link');
  const shareInput = shareLink.querySelector('input');
  const shareStatus = document.querySelector('#share-status');

  shareButton.onclick = () => {
    const url = location.protocol === 'file:'
      ? new URL('https://kawayan.github.io/fractal-diagram-tour/')
      : new URL(location.href);
    url.hash = encodeSharedView(...sharedView());
    if (!decodeSharedView(url.hash, diagrams, palettes.length)) {
      shareStatus.textContent = 'この倍率の構図は共有リンクにできません。';
      return;
    }
    shareInput.value = url.href;
    shareLink.hidden = false;
    shareButton.setAttribute('aria-expanded', 'true');
    shareStatus.textContent = '';
    shareInput.focus();
    shareInput.select();
  };

  document.querySelector('[data-action="copy"]').onclick = async () => {
    try {
      await navigator.clipboard.writeText(shareInput.value);
      shareStatus.textContent = 'リンクをコピーしました。';
    } catch {
      shareInput.focus();
      shareInput.select();
      shareStatus.textContent = '選択したURLを手動でコピーできます。';
    }
  };

  document.querySelector('[data-action="png"]').onclick = () => {
    const surface = pngSurface();
    if (!surface) {
      shareStatus.textContent = '描画が表示されたらPNGを保存できます。';
      return;
    }
    surface.toBlob((blob) => {
      if (!blob) {
        shareStatus.textContent = 'PNGを作成できませんでした。';
        return;
      }
      const download = document.createElement('a');
      const url = URL.createObjectURL(blob);
      download.href = url;
      download.download = 'fractal.png';
      download.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      shareStatus.textContent = 'PNGのダウンロードを開始しました。';
    }, 'image/png');
  };
}
