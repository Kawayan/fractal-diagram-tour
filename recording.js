const videoFormats = ['video/webm;codecs=vp8', 'video/webm;codecs=vp9', 'video/webm', 'video/mp4'];

export function setupRecording(button, download, status, viewSize, drawFirstFrame) {
  const supported = typeof window.MediaRecorder === 'function' && typeof HTMLCanvasElement.prototype.captureStream === 'function';
  const framesPerSecond = 30;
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
    const { recorder, stream, chunks, timer, error, moveFocus } = sessionAtStop;
    clearInterval(timer);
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
    clearInterval(session.timer);
    session.recorder.stop();
    status.textContent = '動画を準備中…';
    updateButton();
  }

  function capture(surface) {
    if (session?.recorder.state !== 'recording' || !surface.width || !surface.height) return;
    const { drawing, width, height } = session;
    const factor = Math.min(width / surface.width, height / surface.height);
    const drawnWidth = surface.width * factor;
    const drawnHeight = surface.height * factor;
    drawing.fillRect(0, 0, width, height);
    drawing.drawImage(surface, (width - drawnWidth) / 2, (height - drawnHeight) / 2, drawnWidth, drawnHeight);
  }

  function begin() {
    const size = viewSize();
    const ratio = Math.min(window.devicePixelRatio || 1, 2,
      1920 / Math.max(size.width, size.height), 1080 / Math.min(size.width, size.height));
    const width = Math.max(2, Math.round(size.width * ratio / 2) * 2);
    const height = Math.max(2, Math.round(size.height * ratio / 2) * 2);
    const latest = document.createElement('canvas');
    const output = document.createElement('canvas');
    latest.width = output.width = width;
    latest.height = output.height = height;
    const drawing = latest.getContext('2d', { alpha: false });
    const encoding = output.getContext('2d', { alpha: false });
    let stream;
    let next;
    try {
      if (!drawing || !encoding) throw new Error('Recording canvas unavailable');
      stream = output.captureStream(framesPerSecond);
      const mimeType = videoFormats.find((type) => MediaRecorder.isTypeSupported?.(type));
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      next = { recorder, stream, drawing, width, height, chunks: [] };
      recorder.ondataavailable = ({ data }) => {
        if (data.size) next.chunks.push(data);
      };
      recorder.onstop = () => save(next);
      recorder.onerror = () => {
        next.error = true;
        save(next);
      };
      session = next;
      recorder.start(1000);
      drawFirstFrame();
      // Copy the latest painted image even while the view is stationary.
      next.timer = setInterval(() => encoding.drawImage(latest, 0, 0), 1000 / framesPerSecond);
      encoding.drawImage(latest, 0, 0);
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
