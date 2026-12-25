// Barcode reading. iPhone Safari has no built-in barcode reader, so ZXing is bundled with the app.
let ready;
export function loadReader() {
  ready ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'vendor/zxing-reader.js';
    s.onload = () => {
      window.ZXingWASM.prepareZXingModule({ overrides: { locateFile: (p, prefix) => (p.endsWith('.wasm') ? new URL('vendor/zxing_reader.wasm', document.baseURI).href : prefix + p) } });
      resolve(window.ZXingWASM);
    };
    s.onerror = () => { ready = undefined; reject(new Error('reader')); };
    document.head.append(s);
  });
  return ready;
}

// Each pass rescues a different kind of poor picture. The first is the plain picture.
const PASSES = [
  {},
  { sharpen: 2 },                                  // book held too close to focus
  { scale: 0.5 },                                  // grainy, low light
  { sharpen: 4, binarizer: 'GlobalHistogram' },    // more blur
  { turn: 45 },                                    // held diagonally
  { scale: 0.5, sharpen: 2 },
];

async function read(source, passes = PASSES) {
  const zx = await loadReader();
  let other = null;
  for (const pass of passes) {
    const found = await zx.readBarcodes(prepare(source, pass), { formats: ['EAN13'], tryHarder: true, maxNumberOfSymbols: 4, binarizer: pass.binarizer || 'LocalAverage' });
    const codes = found.filter((f) => f.isValid).map((f) => f.text.slice(0, 13));
    const isbn = codes.find((c) => /^97[89]/.test(c));
    if (isbn) return isbn;
    other ||= codes[0];
  }
  return other || null;
}

const work = document.createElement('canvas');
function prepare(source, { scale = 1, turn = 0, sharpen = 0 }) {
  const w = work.width = Math.round(source.width * scale), h = work.height = Math.round(source.height * scale);
  const ctx = work.getContext('2d', { willReadFrequently: true });
  if (turn) { ctx.translate(w / 2, h / 2); ctx.rotate((turn * Math.PI) / 180); ctx.translate(-w / 2, -h / 2); }
  ctx.drawImage(source, 0, 0, w, h);
  const image = ctx.getImageData(0, 0, w, h);
  if (sharpen) sharpenRows(image, sharpen);
  return image;
}

// Unsharp mask in grey, using a box blur of radius 3 in both directions.
function sharpenRows({ data, width: w, height: h }, amount) {
  const R = 3, n = 2 * R + 1;
  const grey = new Float32Array(w * h), rows = new Float32Array(w * h);
  for (let i = 0; i < grey.length; i++) grey[i] = (data[i * 4] * 77 + data[i * 4 + 1] * 150 + data[i * 4 + 2] * 29) / 256;
  const box = (from, to, count, length, step, stride) => {
    for (let line = 0; line < count; line++) {
      const at = (k) => from[line * stride + Math.min(length - 1, Math.max(0, k)) * step];
      let sum = 0;
      for (let k = -R; k <= R; k++) sum += at(k);
      for (let k = 0; k < length; k++) { to[line * stride + k * step] = sum / n; sum += at(k + R + 1) - at(k - R); }
    }
  };
  const soft = new Float32Array(w * h);
  box(grey, rows, h, w, 1, w);
  box(rows, soft, w, h, w, 1);
  for (let i = 0; i < grey.length; i++) data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = grey[i] + amount * (grey[i] - soft[i]);
}

// Phone photos are far larger than a barcode needs, so they are brought down to a workable size first.
export async function readPhoto(file) {
  const picture = await createImageBitmap(file);
  const c = document.createElement('canvas');
  for (const longest of [1600, 2800]) {
    const k = Math.min(1, longest / Math.max(picture.width, picture.height));
    c.width = Math.round(picture.width * k); c.height = Math.round(picture.height * k);
    c.getContext('2d').drawImage(picture, 0, 0, c.width, c.height);
    const code = await read(c);
    if (code || k === 1) return code;
  }
  return null;
}

export async function startCamera(video, onCode) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('no-camera');
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
  });
  let live = true, last = '', lastAt = 0;
  const stop = () => { live = false; stream.getTracks().forEach((t) => t.stop()); video.srcObject = null; };
  try {
    video.srcObject = stream;
    await video.play();
    await loadReader();
  } catch (e) { stop(); throw e; }
  // Not every phone offers this; those that don't already refocus by themselves.
  stream.getVideoTracks()[0].applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
  let turnNo = 0;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  (async () => {
    while (live) {
      if (video.videoWidth && !document.hidden) {
        canvas.width = video.videoWidth; canvas.height = video.videoHeight;
        ctx.drawImage(video, 0, 0);
        try {
          const code = await read(canvas, [PASSES[0], PASSES[1 + (turnNo++ % (PASSES.length - 1))]]);
          // The same barcode stays in view for a while; report it once.
          if (live && code) {
            if (code !== last || Date.now() - lastAt > 4000) onCode(code);
            last = code; lastAt = Date.now();
          }
        } catch { /* unreadable frame */ }
      }
      await new Promise((r) => setTimeout(r, 80));
    }
  })();
  return stop;
}
