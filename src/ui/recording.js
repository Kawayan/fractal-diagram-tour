// Prefer VP9 for high-DPI Canvas recordings and keep VP8 for browser compatibility.
const videoFormats = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'];

export function setupRecording(button, download, status, viewSize, drawFirstFrame, preferSoftwareCapture) {
  const supported = typeof window.MediaRecorder === 'function' && typeof HTMLCanvasElement.prototype.captureStream === 'function';
  const framesPerSecond = 30;
  const frameInterval = 1000 / framesPerSecond;
  const stillInterval = 250;
  let ready = false;
  let session;
  let downloadUrl;

  function updateButton() {
    const active = session?.recorder.state === 'recording';
    button.disabled = !supported || (session ? !active : !ready);
    button.textContent = active ? '録画を停止' : '録画';
    button.classList.toggle('recording', active);
  }

  function save(sessionAtStop) {
    if (session !== sessionAtStop) return;
    const { recorder, stream, chunks, idleTimer, deferredTimer, error, moveFocus } = sessionAtStop;
    clearTimeout(idleTimer);
    clearTimeout(deferredTimer);
    for (const track of stream.getTracks()) track.stop();
    session = undefined;
    if (chunks.length && !error) {
      const type = chunks[0].type || recorder.mimeType || 'video/webm';
      const file = new Blob(chunks, { type });
      if (downloadUrl) URL.revokeObjectURL(downloadUrl);
      downloadUrl = URL.createObjectURL(file);
      download.href = downloadUrl;
      download.download = `fractal.${type.startsWith('video/mp4') ? 'mp4' : 'webm'}`;
      download.hidden = false;
      status.textContent = '';
      if (moveFocus && [document.body, button].includes(document.activeElement)) download.focus();
    } else {
      status.textContent = error ? '録画を完了できませんでした。' : '保存できる映像がまだありません。';
    }
    updateButton();
  }

  function stop() {
    if (session?.recorder.state !== 'recording') return;
    session.moveFocus = document.activeElement === button;
    clearTimeout(session.idleTimer);
    clearTimeout(session.deferredTimer);
    session.recorder.stop();
    status.textContent = '動画を準備中…';
    updateButton();
  }

  function keepStillFrame(current) {
    clearTimeout(current.idleTimer);
    current.idleTimer = setTimeout(() => {
      if (session !== current || current.recorder.state !== 'recording') return;
      // Keep the timeline advancing while the view is still, without blitting the whole frame.
      current.track?.requestFrame?.();
      current.drawing.drawImage(current.output, 0, 0, 1, 1, 0, 0, 1, 1);
      keepStillFrame(current);
    }, stillInterval);
  }

  function capture(surface, redraw) {
    if (session?.recorder.state !== 'recording' || !surface.width || !surface.height) return;
    const current = session;
    const now = performance.now();
    const delay = current.lastFrame + frameInterval - now;
    if (delay > 1) {
      current.deferredFrame = redraw ?? (() => capture(surface));
      if (!current.deferredTimer) {
        current.deferredTimer = setTimeout(() => {
          current.deferredTimer = 0;
          if (session === current && current.recorder.state === 'recording') current.deferredFrame();
        }, delay);
      }
      return;
    }
    clearTimeout(current.deferredTimer);
    current.deferredTimer = 0;
    current.lastFrame = now;
    const { drawing, width, height } = current;
    const factor = Math.min(width / surface.width, height / surface.height);
    const drawnWidth = surface.width * factor;
    const drawnHeight = surface.height * factor;
    if (drawnWidth !== current.drawnWidth || drawnHeight !== current.drawnHeight) {
      drawing.fillRect(0, 0, width, height);
      current.drawnWidth = drawnWidth;
      current.drawnHeight = drawnHeight;
    }
    current.track?.requestFrame?.();
    drawing.drawImage(surface, (width - drawnWidth) / 2, (height - drawnHeight) / 2, drawnWidth, drawnHeight);
    keepStillFrame(current);
  }

  function begin() {
    const size = viewSize();
    const ratio = Math.min(window.devicePixelRatio || 1, 2,
      1920 / Math.max(size.width, size.height), 1080 / Math.min(size.width, size.height));
    const width = Math.max(2, Math.round(size.width * ratio / 2) * 2);
    const height = Math.max(2, Math.round(size.height * ratio / 2) * 2);
    const output = document.createElement('canvas');
    output.width = width;
    output.height = height;
    const softwareCapture = Boolean(preferSoftwareCapture());
    const drawing = output.getContext('2d', { alpha: false, willReadFrequently: softwareCapture });
    let stream;
    let next;
    try {
      if (!drawing) throw new Error('Recording canvas unavailable');
      // The comparison already schedules changed frames at up to 30 Hz.
      stream = output.captureStream(softwareCapture ? 0 : framesPerSecond);
      let [track] = stream.getVideoTracks();
      if (softwareCapture && typeof track?.requestFrame !== 'function') {
        track?.stop();
        stream = output.captureStream(framesPerSecond);
        [track] = stream.getVideoTracks();
      }
      const mimeType = videoFormats.find((type) => MediaRecorder.isTypeSupported?.(type));
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      next = { recorder, stream, track, output, drawing, width, height, lastFrame: -Infinity, chunks: [] };
      recorder.ondataavailable = ({ data }) => {
        if (data.size) next.chunks.push(data);
      };
      recorder.onstop = () => save(next);
      recorder.onerror = () => {
        next.error = true;
        save(next);
      };
      session = next;
      // The download is available after stopping, so request a finalized recording.
      recorder.start();
      drawFirstFrame();
      status.textContent = '';
      updateButton();
    } catch (error) {
      console.warn('Could not start recording.', error);
      if (next) {
        next.error = true;
        if (next.recorder.state === 'recording') next.recorder.stop();
        save(next);
      } else {
        for (const track of stream?.getTracks() ?? []) track.stop();
      }
      status.textContent = '録画を開始できませんでした。';
      updateButton();
    }
  }

  if (!supported) button.title = 'このブラウザーでは動画の録画に対応していません。';
  button.onclick = () => {
    if (session) stop();
    else if (supported && ready) begin();
  };
  updateButton();
  return {
    capture,
    setReady(value) {
      ready = value;
      updateButton();
    },
  };
}
