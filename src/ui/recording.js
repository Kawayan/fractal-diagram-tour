// VP9 suits large pictures best. Safari can write WebM as well, but the apps of its devices
// only play MP4.
const videoFormats = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'];
if (navigator.vendor?.startsWith('Apple')) videoFormats.unshift('video/mp4');
const emptyFile = 1000; // bytes; a file with a header and no picture is smaller
const framesPerSecond = 30;
const frameInterval = 1000 / framesPerSecond;
const stillInterval = 250;
const longestWarmUp = 3000; // ms to wait for the encoder before a recording
const longestFirstPicture = 15000; // ms to wait for it after a recording that was stopped early

// Records the picture, without the controls, as a video.
//   button              starts and stops it, and shows for how long it has been running. The
//                       first video begins once the encoder is ready, up to a second later
//   viewSize()          returns the { width, height } of the stage in CSS pixels
//   drawFirstFrame()    makes the renderer pass its picture to capture()
//   onDone(file, type)  gets the finished video, or nothing if it failed; `failure` tells why
export function setupRecording(button, { viewSize, drawFirstFrame, onDone }) {
  const supported = typeof window.MediaRecorder === 'function' && typeof HTMLCanvasElement.prototype.captureStream === 'function';
  const text = button.querySelector('span');
  const mimeType = supported ? videoFormats.find((type) => MediaRecorder.isTypeSupported?.(type)) : undefined;
  let session;
  let warm; // a promise, once the encoder is asked for
  let starting = false;

  // The first recorder of a browser takes up to a second to load its encoder. The pictures of
  // that time would be missing in the video, so a small recorder that nobody sees goes ahead.
  function warmUp() {
    warm ??= new Promise((resolve) => {
      const canvas = Object.assign(document.createElement('canvas'), { width: 64, height: 64 }), drawing = canvas.getContext('2d');
      const stream = canvas.captureStream(framesPerSecond), recorder = new MediaRecorder(stream, { ...mimeType && { mimeType } });
      const painter = setInterval(() => drawing.fillRect(0, 0, 64, 64), frameInterval);
      const limit = setTimeout(end, longestWarmUp);
      function end() {
        clearInterval(painter);
        clearTimeout(limit);
        recorder.onstart = recorder.onerror = null;
        if (recorder.state !== 'inactive') recorder.stop();
        for (const track of stream.getTracks()) track.stop();
        resolve();
      }
      recorder.onstart = recorder.onerror = end;
      recorder.start();
    }).catch((error) => console.warn('The encoder was not ready in advance.', error));
    return warm;
  }

  function show(state) {
    button.disabled = !supported;
    // A disabled button would lose the focus.
    if (state === 'saving') button.setAttribute('aria-disabled', 'true');
    else button.removeAttribute('aria-disabled');
    button.toggleAttribute('data-on', state !== 'ready');
    // The clock would otherwise be read out every second.
    if (state === 'recording') button.setAttribute('aria-label', '録画を停止');
    else button.removeAttribute('aria-label');
    text.textContent = { recording: '停止 0:00', saving: '準備中' }[state] ?? '録画';
  }

  function release({ stream, idleTimer, deferredTimer, clock, patience }) {
    clearTimeout(idleTimer);
    clearTimeout(deferredTimer);
    clearTimeout(patience);
    clearInterval(clock);
    for (const track of stream.getTracks()) track.stop();
  }

  function finish(current) {
    if (session !== current) return;
    const { recorder, chunks, failed } = current;
    release(current);
    session = undefined;
    show('ready');
    if (failed) onDone(undefined, '録画を完了できませんでした。');
    else if (chunks.reduce((sum, { size }) => sum + size, 0) < emptyFile) onDone(undefined, '保存できる映像がまだありません。');
    else {
      const type = chunks[0].type || recorder.mimeType || 'video/webm';
      onDone(new Blob(chunks, { type }), type.startsWith('video/mp4') ? 'mp4' : 'webm');
    }
  }

  function stop() {
    const current = session;
    if (current?.recorder.state !== 'recording' || current.stopping) return;
    current.stopping = true;
    clearInterval(current.clock);
    show('saving');
    // On a busy computer the encoder can still be on its way, and the file would be empty.
    if (current.started) end(current);
    else current.patience = setTimeout(end, longestFirstPicture, current);
  }

  function end(current) {
    if (current.recorder.state !== 'recording') return;
    clearTimeout(current.idleTimer);
    clearTimeout(current.deferredTimer);
    current.recorder.stop();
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

  // Adds a picture to the video. One that comes too soon after the last waits; redraw()
  // then passes it again, because a WebGL canvas can only be read right after drawing.
  function capture(surface, redraw) {
    if (session?.recorder.state !== 'recording' || !surface.width || !surface.height) return;
    const current = session;
    const now = performance.now();
    const delay = current.lastFrame + frameInterval - now;
    if (delay > 1) {
      current.deferredFrame = redraw ?? (() => capture(surface));
      current.deferredTimer ||= setTimeout(() => {
        current.deferredTimer = 0;
        if (session === current && current.recorder.state === 'recording') current.deferredFrame();
      }, delay);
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
    const output = document.createElement('canvas');
    output.width = Math.max(2, Math.round(size.width * ratio / 2) * 2);
    output.height = Math.max(2, Math.round(size.height * ratio / 2) * 2);
    let current;
    let stream;
    try {
      const drawing = output.getContext('2d', { alpha: false });
      if (!drawing) throw new Error('Recording canvas unavailable');
      stream = output.captureStream(framesPerSecond);
      const [track] = stream.getVideoTracks();
      const recorder = new MediaRecorder(stream, { ...mimeType && { mimeType }, videoBitsPerSecond: Math.round(output.width * output.height * framesPerSecond * 0.2) });
      const { width, height } = output;
      current = { recorder, stream, track, output, drawing, width, height, lastFrame: -Infinity, chunks: [] };
      recorder.ondataavailable = ({ data }) => {
        if (data.size) current.chunks.push(data);
      };
      recorder.onstart = () => {
        current.started = true;
        if (current.stopping) end(current);
      };
      recorder.onstop = () => finish(current);
      recorder.onerror = () => {
        current.failed = true;
        finish(current);
      };
      session = current;
      // The file is made after stopping, so request a finalized recording.
      recorder.start();
      show('recording');
      const start = performance.now();
      current.clock = setInterval(() => {
        const seconds = Math.floor((performance.now() - start) / 1000);
        text.textContent = `停止 ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
      }, 500);
      drawFirstFrame();
    } catch (error) {
      console.warn('Could not start recording.', error);
      if (current) release(current);
      else for (const track of stream?.getTracks() ?? []) track.stop();
      session = undefined;
      show('ready');
      onDone(undefined, '録画を開始できませんでした。');
    }
  }

  if (!supported) button.title = 'このブラウザーは録画に対応していません。';
  show('ready');
  return {
    capture,
    async toggle() {
      if (session) return stop();
      if (!supported || starting) return;
      starting = true;
      show('saving');
      await warmUp();
      starting = false;
      begin();
    },
    get active() { return Boolean(session); },
  };
}
