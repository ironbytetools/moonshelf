// Draws "my year in books" as one tall picture, sized for a phone story, on the phone itself.
import { keepsake, moon } from './art.js';
import { spineWidth, spineTitle, hash } from './shelf.js';
import { spineColor } from './covers.js';
import { sayMinutes } from './books.js';

const W = 1080, H = 1920, M = 84;

export async function drawRecap(recap, { year, title }) {
  // The card always uses the evening colours, whatever the app is set to.
  const evening = Object.assign(document.createElement('div'), { hidden: true });
  evening.dataset.theme = 'dark';
  document.body.append(evening);
  const styles = getComputedStyle(evening), token = (n) => styles.getPropertyValue(n).trim();
  const css = await (await fetch('art.css')).text();
  const names = [...new Set(css.match(/--art-[a-z-]+/g))];
  const vars = `svg{${names.map((n) => `${n}:${token(n)}`).join(';')}}`;
  const c = Object.fromEntries(['--art-sky', '--art-cream', '--art-cream-dark', '--art-pink', '--art-glow', '--art-wood', '--art-wood-lit', '--art-back', '--spine-ink-dark', '--spine-ink-light', '--spine-shade', '--spine-shine'].map((n) => [n, token(n)]));
  evening.remove();
  const picture = async (svg, w, h) => {
    const img = new Image();
    img.src = `data:image/svg+xml,${encodeURIComponent(svg.replace('<svg ', `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" `).replace(/(<svg[^>]*>)/, `$1<style>${css}${vars}</style>`))}`;
    await img.decode();
    return img;
  };
  await Promise.all(['600 40px "IBM Plex Sans"', '400 40px "IBM Plex Sans"'].map((f) => document.fonts.load(f)));

  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const x = canvas.getContext('2d');
  const write = (s, at, y, size, { colour = '--art-cream', bold = false, align = 'left', max = W - M * 2 } = {}) => {
    x.fillStyle = c[colour]; x.textAlign = align;
    // Long lines shrink a little, then are cut.
    let px = size, words = s;
    const font = () => { x.font = `${bold ? 600 : 400} ${px}px "IBM Plex Sans", system-ui, sans-serif`; };
    font();
    while (x.measureText(words).width > max && px > size * 0.7) { px -= 2; font(); }
    while (x.measureText(words).width > max && words.length > 4) words = `${words.replace(/…$/, '').slice(0, -1).trimEnd()}…`;
    x.fillText(words, at, y);
  };

  x.fillStyle = c['--art-sky']; x.fillRect(0, 0, W, H);
  x.fillStyle = c['--art-glow'];
  // Placed by hand in the gaps, so no star ever sits behind words.
  for (const [sx, sy, r] of [[90, 70, 5], [210, 96, 9], [380, 60, 5], [470, 120, 6], [600, 80, 10], [590, 200, 5], [630, 330, 7], [575, 420, 5], [700, 60, 5], [980, 90, 8], [1030, 230, 5], [1020, 420, 9], [660, 480, 8], [820, 500, 5], [960, 530, 6], [470, 480, 5], [150, 520, 6], [340, 535, 5], [36, 300, 6], [40, 620, 5], [1040, 700, 6], [180, 745, 6], [520, 752, 5], [860, 744, 8], [36, 1000, 8], [1044, 960, 5], [420, 1158, 5], [760, 1152, 7], [980, 1130, 5], [30, 1400, 5], [1050, 1330, 6], [130, 1800, 7], [900, 1790, 9], [270, 1870, 5], [780, 1876, 5], [1010, 1860, 6]]) {
    x.beginPath();
    for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4, d = k % 2 ? r * 0.4 : r; x.lineTo(sx + Math.cos(a) * d, sy + Math.sin(a) * d); }
    x.fill();
  }
  const full = await picture(moon(0.5), 340, 340);
  x.drawImage(full, W - 340 - M, 110);
  write(title, M, 190, 46, { max: W - 340 - M * 3 });
  write(String(year), M, 370, 190, { bold: true, max: 520 });
  write('in books', M, 450, 64, { colour: '--art-pink', bold: true });

  const facts = [[recap.count.toLocaleString(), recap.count === 1 ? 'book finished' : 'books finished'], [recap.pages.toLocaleString(), 'pages turned']];
  if (recap.minutes) facts.push([sayMinutes(recap.minutes), 'by the reading timer']);
  else if (recap.rating) facts.push([recap.rating.toFixed(1), 'stars on average']);
  const col = (W - M * 2) / facts.length;
  facts.forEach(([n, what], i) => { write(n, M + col * i, 640, 88, { bold: true, max: col - 24 }); write(what, M + col * i, 690, 32, { colour: '--art-cream-dark', max: col - 24 }); });

  let y = 790;
  if (recap.favourite) {
    const b = recap.favourite, cw = 220, ch = 330;
    if (b.cover.startsWith('data:')) {
      const img = new Image(); img.src = b.cover; await img.decode();
      const k = Math.max(cw / img.width, ch / img.height), w = cw / k, h = ch / k;
      x.drawImage(img, (img.width - w) / 2, (img.height - h) / 2, w, h, M, y, cw, ch);
    } else { x.fillStyle = spineColor(b); x.fillRect(M, y, cw, ch); const heart = await picture(keepsake('candle'), 102, 180); x.drawImage(heart, M + 59, y + 75); }
    const at = M + cw + 44, room = W - at - M;
    const lines = [[b.rating ? 'Favorite book' : 'One to remember', b.title]];
    if (recap.author) lines.push(['Most-read author', recap.author.name]);
    if (recap.busiest) lines.push(['Coziest month', `${new Date(2000, recap.busiest.month - 1, 1).toLocaleDateString(undefined, { month: 'long' })}, ${recap.busiest.count} books`]);
    else if (recap.longest?.pages && recap.longest !== b) lines.push(['Longest read', recap.longest.title]);
    lines.forEach(([k, v], i) => { write(k, at, y + 34 + i * 118, 32, { colour: '--art-cream-dark', max: room }); write(v, at, y + 84 + i * 118, 46, { bold: true, max: room }); });
  }

  // Her finished books, standing on a shelf at the foot of the card.
  y = 1210;
  const S = 2.6, foot = 1690, left = M, right = W - M;
  x.fillStyle = c['--art-back']; x.fillRect(left, y, right - left, foot - y);
  x.fillStyle = c['--art-wood']; x.fillRect(left - 28, y, 28, foot - y + 36); x.fillRect(right, y, 28, foot - y + 36); x.fillRect(left - 28, foot, right - left + 56, 36);
  x.fillStyle = c['--art-wood-lit']; x.fillRect(left - 40, y - 24, right - left + 80, 24); x.fillRect(left, foot, right - left, 8);
  const cat = await picture(keepsake('cat'), 218, 114);
  let at = left + 18, shown = 0;
  for (const b of recap.books) {
    const w = spineWidth(b) * S * 0.72, h = 400 - (hash(b.title) >> 4) % 4 * 22;
    if (at + w > right - 250) break;
    const colour = spineColor(b), dark = lightness(colour) > 0.18;
    x.fillStyle = colour; x.fillRect(at, foot - h, w, h);
    const shine = x.createLinearGradient(at, 0, at + w, 0);
    [[0, '--spine-shade'], [0.22, '--spine-shine'], [0.5, null], [0.75, null], [1, '--spine-shade']].forEach(([s, n]) => shine.addColorStop(s, n ? c[n] : 'transparent'));
    x.fillStyle = shine; x.fillRect(at, foot - h, w, h);
    x.save(); x.translate(at + w / 2, foot - h / 2); x.rotate(Math.PI / 2); x.textBaseline = 'middle';
    write(spineTitle(b.title, b.series?.name), 0, 0, 30, { colour: dark ? '--spine-ink-dark' : '--spine-ink-light', bold: true, align: 'center', max: h - 50 });
    x.restore();
    at += w + 5; shown += 1;
  }
  x.drawImage(cat, right - 236, foot - 114);
  if (shown < recap.count) write(`and ${recap.count - shown} more`, W / 2, 1790, 34, { colour: '--art-cream-dark', align: 'center' });
  write('Moonshelf', W / 2, 1855, 38, { colour: '--art-pink', bold: true, align: 'center' });
  return new Promise((done, fail) => { canvas.toBlob((b) => (b ? done(b) : fail(new Error('no picture'))), 'image/png'); });
}
function lightness(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
