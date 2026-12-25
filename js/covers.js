// Cover pictures are shrunk and kept with the book, so the shelf works offline and backups are complete.
const token = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

// A book with no cover picture takes one of Gridiron's eight chart colours, always the same one.
export function spineColor(book) {
  if (book.color) return book.color;
  let h = 0;
  for (const c of book.title + book.author) h = (h * 31 + c.codePointAt(0)) >>> 0;
  return token(`--chart-${(h % 8) + 1}`);
}

export function inkOn(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.18 ? 'var(--spine-ink-dark)' : 'var(--spine-ink-light)';
}

export async function coverFromBlob(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    if (img.naturalWidth < 20) return null; // Open Library's "no cover" pixel
    const scale = Math.min(1, 320 / img.naturalWidth, 480 / img.naturalHeight);
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * scale);
    c.height = Math.round(img.naturalHeight * scale);
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return { cover: c.toDataURL('image/jpeg', 0.82), color: mainColor(ctx.getImageData(0, 0, c.width, c.height).data) };
  } finally { URL.revokeObjectURL(url); }
}

export async function coverFromUrl(url) {
  if (!url) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) return null;
    return await coverFromBlob(await res.blob());
  } catch { return { cover: url, color: '' }; } // still show it from the web
}

// The commonest colour, with vivid colours favoured over paper white and black.
function mainColor(px) {
  const bins = new Map();
  for (let i = 0; i < px.length; i += 28) {
    const [r, g, b] = [px[i], px[i + 1], px[i + 2]];
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const weight = 0.15 + (max ? (max - min) / max : 0) * (max / 255);
    const key = (r >> 5) * 64 + (g >> 5) * 8 + (b >> 5);
    const bin = bins.get(key) || { w: 0, r: 0, g: 0, b: 0 };
    bin.w += weight; bin.r += r * weight; bin.g += g * weight; bin.b += b * weight;
    bins.set(key, bin);
  }
  const top = [...bins.values()].sort((a, b) => b.w - a.w)[0];
  return '#' + ['r', 'g', 'b'].map((k) => Math.round(top[k] / top.w).toString(16).padStart(2, '0')).join('');
}
