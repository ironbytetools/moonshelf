// The cozy drawings. Flat shapes with square corners and Gridiron's outline weight, coloured only
// through the --art tokens, so every drawing follows the light, dark and high-contrast themes.
// Keepsakes stand on y = h. "a-" classes are fills; see art.css.
const g = (cls, shapes) => `<g class="${cls}">${shapes}</g>`;
const box = (cls, x, y, w, h) => `<rect class="${cls}" x="${x}" y="${y}" width="${w}" height="${h}"/>`;
const dot = (cls, x, y, r) => `<circle class="${cls}" cx="${x}" cy="${y}" r="${r}"/>`;
const shape = (cls, d) => `<path class="${cls}" d="${d}"/>`;
const line = (cls, d, w = 2) => `<path class="a-line ${cls}" d="${d}" stroke-width="${w}"/>`;
const star = (cls, x, y, r) => shape(cls, `M${x} ${y - r}L${x + r * 0.28} ${y - r * 0.28}L${x + r} ${y}L${x + r * 0.28} ${y + r * 0.28}L${x} ${y + r}L${x - r * 0.28} ${y + r * 0.28}L${x - r} ${y}L${x - r * 0.28} ${y - r * 0.28}Z`);
const heart = (cls, x, y, s) => shape(cls, `M${x} ${y + s}L${x - s} ${y - s * 0.1}A${s * 0.56} ${s * 0.56} 0 0 1 ${x} ${y - s * 0.55}A${s * 0.56} ${s * 0.56} 0 0 1 ${x + s} ${y - s * 0.1}Z`);

export const KEEPSAKES = {
  fern: { w: 50, h: 70, art: () => shape('a-leaf', 'M25 48C24 30 16 16 4 10C2 26 10 42 25 48Z') + shape('a-leaf2', 'M25 48C26 28 34 12 46 6C50 24 42 42 25 48Z') + shape('a-leaf', 'M25 48C20 32 21 14 27 2C34 16 33 34 25 48Z') + line('s-leaf2', 'M27 12V46M8 15Q20 28 25 46M43 12Q32 26 25 46', 1.5) + box('a-pink', 10, 46, 30, 7) + shape('a-pink2', 'M13 53H37L34 70H16Z') },
  mug: { w: 44, h: 52, art: () => line('s-cream2', 'M14 16C10 11 18 8 14 2M24 16C20 11 28 8 24 2', 2) + line('s-cream', 'M33 29H40V42H33', 5) + box('a-cream', 4, 22, 31, 30) + box('a-cream2', 4, 22, 31, 4) + heart('a-pink', 19.5, 38, 7) },
  candle: { w: 34, h: 60, art: () => dot('a-halo', 17, 18, 16) + shape('a-glow', 'M17 6C23 14 23 23 17 24C11 23 11 14 17 6Z') + shape('a-cream', 'M17 14C19.500 18 19.500 22 17 23C14.500 22 14.500 18 17 14Z') + line('s-ink', 'M17 23V28', 1.5) + box('a-cream', 9, 28, 16, 25) + shape('a-cream2', 'M20 28H25V40H22V34H20Z') + box('a-metal', 3, 53, 28, 7) },
  cat: { w: 84, h: 44, art: () => shape('a-fur', 'M10 44C2 28 18 12 42 12C62 12 76 24 74 44Z') + shape('a-fur2', 'M30 44C30 32 44 24 58 26C70 28 76 36 74 44Z') + shape('a-fur', 'M46 22L48 6L58 14H68L78 6L80 24C82 36 74 42 63 42C52 42 45 34 46 22Z') + shape('a-pink', 'M50 12L55 15L50 19ZM76 12L71 15L76 19Z') + line('s-ink', 'M53 27Q56 30 59 27M67 27Q70 30 73 27M61 33Q63 35 65 33', 1.8) + shape('a-fur', 'M10 44C6 36 14 34 24 37C34 40 42 38 48 38V44Z') },
  lamp: { w: 58, h: 112, art: () => dot('a-halo', 29, 40, 28) + shape('a-pink', 'M16 14H42L54 48H4Z') + shape('a-pink2', 'M34 14H42L54 48H40Z') + box('a-glow', 4, 48, 50, 4) + box('a-metal', 26, 52, 6, 44) + line('s-metal', 'M44 52V66', 1.5) + dot('a-glow', 44, 68, 2.5) + box('a-metal', 14, 96, 30, 6) + box('a-wood', 9, 102, 40, 10) },
  globe: { w: 58, h: 76, art: () => line('s-metal', 'M40 8A26 26 0 1 1 13 47', 3) + dot('a-sky', 28, 32, 21) + shape('a-leaf', 'M12 24C16 14 26 11 32 15C34 20 27 22 28 28C22 32 16 32 12 24ZM32 32C40 28 46 32 46 36C42 46 34 50 30 46C28 40 28 36 32 32Z') + box('a-metal', 26, 58, 5, 8) + box('a-wood', 12, 66, 34, 10) + box('a-wood2', 12, 66, 34, 3) },
  hourglass: { w: 40, h: 68, art: () => box('a-wood', 3, 0, 34, 7) + box('a-wood', 3, 61, 34, 7) + shape('a-glass', 'M8 7H32C32 22 24 28 22 34C24 40 32 46 32 61H8C8 46 16 40 18 34C16 28 8 22 8 7Z') + shape('a-pink', 'M11 18H29C27 25 22 29 20.500 34H19.500C18 29 13 25 11 18ZM10 61C11 52 17 50 20 46C23 50 29 52 30 61Z') + line('s-pink', 'M20 34V50', 1.5) + line('s-wood2', 'M5 7V61M35 7V61', 2.5) },
  quill: { w: 50, h: 78, art: () => shape('a-cream', 'M24 58C22 36 30 12 48 2C48 24 42 44 26 58Z') + shape('a-cream2', 'M25 58C34 40 40 22 48 2C48 24 42 44 26 58Z') + line('s-metal', 'M22 64C28 44 36 24 46 6', 1.5) + box('a-metal', 14, 52, 18, 5) + shape('a-night', 'M10 57H36V78H10Z') + shape('a-pink', 'M10 66H36V74H10Z') },
  letter: { w: 56, h: 42, art: () => box('a-cream', 2, 4, 52, 38) + shape('a-cream2', 'M2 42L23 22H33L54 42Z') + line('s-cream3', 'M2 4L28 27L54 4', 2) + heart('a-pink', 28, 25, 8) },
  starjar: { w: 46, h: 66, art: () => box('a-wood', 9, 0, 28, 9) + shape('a-glass', 'M11 9H35V15L42 22V66H4V22L11 15Z') + star('a-glow', 16, 56, 8) + star('a-pink', 30, 54, 8) + star('a-glow', 24, 40, 8) + star('a-glow', 35, 32, 5) + star('a-pink', 13, 34, 5) + line('s-glass', 'M9 26V58', 2) },
  bookends: { w: 46, h: 76, art: () => box('a-metal', 0, 68, 46, 8) + box('a-metal', 38, 10, 8, 58) + shape('a-glow', 'M33 8A29 29 0 1 0 38 58A24 24 0 0 1 33 8Z') + star('a-pink', 30, 34, 6) },
  trophy: { w: 52, h: 74, art: () => line('s-glow2', 'M12 10H4V20Q4 30 16 31M40 10H48V20Q48 30 36 31', 4) + shape('a-glow', 'M11 4H41V24C41 38 32 42 26 42C20 42 11 38 11 24Z') + shape('a-glow2', 'M32 4H41V24C41 38 32 42 26 42C32 36 33 28 32 4Z') + heart('a-pink', 24, 20, 8) + box('a-glow2', 23, 42, 6, 14) + box('a-wood', 12, 56, 28, 18) + box('a-wood2', 12, 56, 28, 4) },
  telescope: { w: 78, h: 84, art: () => line('s-wood', 'M38 42L22 84M38 42L54 84M38 42V82', 4) + `<g transform="rotate(-24 38 34)">${box('a-night', 10, 25, 34, 18)}${box('a-metal', 42, 22, 26, 24)}${box('a-glow', 66, 20, 6, 28)}${box('a-metal', 4, 28, 8, 12)}${box('a-pink', 20, 25, 5, 18)}</g>` + dot('a-metal', 38, 42, 5) },
  teapot: { w: 72, h: 54, art: () => line('s-pink2', 'M14 24H6V42H16', 5) + shape('a-pink', 'M14 20H54V46L48 54H20L14 46Z') + shape('a-pink2', 'M52 34L66 18H72L58 46H52Z') + box('a-pink2', 12, 16, 44, 5) + box('a-cream', 30, 8, 8, 8) + dot('a-cream', 26, 36, 3) + dot('a-cream', 34, 42, 3) + dot('a-cream', 42, 34, 3) },
  frame: { w: 58, h: 70, art: () => box('a-wood', 0, 0, 58, 66) + box('a-wood2', 0, 0, 58, 5) + box('a-cream', 8, 9, 42, 48) + shape('a-pink', 'M16 18H26V28L21 34H16L20 28H16ZM30 18H40V28L35 34H30L34 28H30Z') + line('s-cream2', 'M16 42H42M16 49H34', 2.5) + box('a-wood3', 8, 66, 8, 4) + box('a-wood3', 42, 66, 8, 4) },
  clock: { w: 60, h: 72, art: () => shape('a-wood', 'M6 62V26A24 24 0 0 1 54 26V62Z') + box('a-wood2', 0, 62, 60, 10) + dot('a-glow', 30, 30, 18) + dot('a-cream', 30, 30, 14.5) + line('s-ink', 'M30 30V20M30 30L37 34', 2) + dot('a-pink', 30, 30, 2.5) + box('a-pink', 22, 53, 16, 4) },
  lights: { w: 120, h: 34, art: () => line('s-metal', 'M0 2Q30 26 60 8Q90 26 120 2', 1.5) + [[14, 12], [32, 18], [50, 13], [70, 13], [88, 18], [106, 12]].map(([x, y], i) => dot('a-halo', x, y + 6, 8) + dot(i % 2 ? 'a-pink' : 'a-glow', x, y + 6, 4)).join('') },
};
export const keepsake = (id, cls = '') => { const k = KEEPSAKES[id]; return `<svg class="art ${cls}" viewBox="0 0 ${k.w} ${k.h}" aria-hidden="true">${k.art()}</svg>`; };

// The moon, from new (0) through full (0.5) to new (1).
export function moon(phase, cls = '') {
  const lit = phase < 0.5, bulge = Math.cos(phase * 2 * Math.PI) * 45;
  const edge = `A${Math.abs(bulge).toFixed(1)} 45 0 0 ${(lit ? bulge > 0 : bulge < 0) ? 0 : 1} 50 5`;
  return `<svg class="art moon ${cls}" viewBox="0 0 100 100" aria-hidden="true"><circle class="a-moon2" cx="50" cy="50" r="45"/>${phase > 0.005 && phase < 0.995 ? shape('a-moon', `M50 5A45 45 0 0 ${lit ? 1 : 0} 50 95${edge}Z`) : ''}</svg>`;
}
export const moonTonight = (now = Date.now()) => (((now - Date.UTC(2000, 0, 6, 18, 14)) / 864e5 / 29.530588853) % 1 + 1) % 1;

// Home page window: curtains, a sky that follows the theme, and a sill to rest things on.
// What falls past the window, and what lies along the top of the bookcase.
const FALL = {
  winter: (x, y, i) => dot('a-snow', x, y, i % 3 ? 2 : 3),
  spring: (x, y, i) => shape(i % 2 ? 'a-pink' : 'a-petal', `M${x} ${y}q4 -5 7 0q-3 5 -7 0Z`),
  autumn: (x, y, i) => shape(i % 2 ? 'a-ember' : 'a-glow2', `M${x} ${y}l4 -4l4 4l-4 6Z`),
  summer: (x, y) => dot('a-halo', x, y, 5) + dot('a-glow', x, y, 1.8),
};
function weather(season) {
  if (!FALL[season]) return '';
  const spots = [[12, 20], [44, 70], [70, 8], [98, 48], [124, 84], [150, 30], [186, 62], [214, 14], [30, 96], [168, 92]];
  return `<svg x="64" y="0" width="230" height="108" viewBox="0 0 230 108" class="weather ${season}">${spots.map(([x, y], i) => `<g style="--n:${i}">${FALL[season](x, y, i)}</g>`).join('')}</svg>`;
}
const LEDGE = {
  winter: () => shape('a-snow', 'M0 14V8Q8 2 18 6Q28 0 40 5Q52 1 62 7Q72 3 80 8V14Z') + shape('a-snow', 'M10 14H18V20L14 24L10 20ZM52 14H58V18L55 21L52 18Z'),
  spring: () => line('s-wood2', 'M0 12Q20 6 40 11T80 12', 2) + [[10, 9], [30, 7], [52, 11], [70, 9]].map(([x, y], i) => dot(i % 2 ? 'a-petal' : 'a-pink', x - 3, y, 3) + dot(i % 2 ? 'a-petal' : 'a-pink', x + 3, y, 3) + dot(i % 2 ? 'a-petal' : 'a-pink', x, y - 4, 3) + dot('a-glow', x, y - 1, 1.8)).join(''),
  summer: () => line('s-leaf2', 'M0 12Q20 7 40 12T80 12', 2) + [[8, 11], [24, 9], [40, 12], [56, 13], [72, 12]].map(([x, y], i) => shape(i % 2 ? 'a-leaf' : 'a-leaf2', `M${x} ${y}q1 -9 9 -9q0 8 -9 9Z`)).join('') + dot('a-glow', 34, 8, 4) + dot('a-wood', 34, 8, 1.6),
  autumn: () => [[8, 9, 'a-ember'], [22, 10, 'a-glow2'], [38, 8, 'a-pink2'], [54, 10, 'a-ember'], [70, 9, 'a-glow2']].map(([x, y, c]) => shape(c, `M${x - 7} ${y + 4}L${x - 3} ${y - 5}L${x + 1} ${y - 2}L${x + 7} ${y - 6}L${x + 5} ${y + 5}Z`)).join(''),
};
export const ledge = (season) => (LEDGE[season] ? `<div class="ledge" aria-hidden="true">${`<svg class="art" viewBox="0 0 80 24">${LEDGE[season]()}</svg>`.repeat(9)}</div>` : '');
export function seasonOf(date, where) {
  if (where === 'off') return '';
  const n = Math.floor(((date.getMonth() + 1) % 12) / 3); // December starts the winter
  return ['winter', 'spring', 'summer', 'autumn'][(n + (where === 'south' ? 2 : 0)) % 4];
}

export function windowScene(season = '') {
  const phase = moonTonight(), sky = [[96, 24], [130, 58], [164, 20], [196, 76], [152, 40], [118, 34], [200, 24], [250, 70]];
  return `<svg class="art scene" viewBox="0 0 358 128" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    ${box('a-wall', -200, 0, 758, 128)}${box('a-wood', 56, 0, 246, 116)}${box('a-sky', 64, 0, 230, 108)}
    ${g('stars', sky.map(([x, y], i) => star('a-glow', x, y, i % 3 ? 2.5 : 4)).join(''))}
    <svg x="212" y="10" width="38" height="40" viewBox="0 0 100 100">${moon(phase).replace(/<\/?svg[^>]*>/g, '')}</svg>
    ${weather(season)}
    ${g('clouds', shape('a-cloud', 'M100 40H148V32H138V24H116V32H100Z'))}
    ${shape('a-hill2', 'M64 92L104 70L150 88L204 62L250 84L294 70V108H64Z')}${shape('a-hill', 'M64 100L120 86L176 100L236 84L294 98V108H64Z')}
    ${box('a-wood', 176, 0, 6, 108)}${box('a-wood', 64, 52, 230, 5)}
    ${shape('a-pink', 'M34 0H92C92 40 84 70 62 84V108H34Z')}${shape('a-pink2', 'M48 0H60V108H48ZM74 0H84C84 34 80 60 70 78L64 82C72 60 75 36 74 0Z')}${box('a-glow', 32, 80, 32, 5)}
    ${shape('a-pink', 'M324 0H266C266 40 274 70 296 84V108H324Z')}${shape('a-pink2', 'M310 0H298V108H310ZM284 0H274C274 34 278 60 288 78L294 82C286 60 283 36 284 0Z')}${box('a-glow', 294, 80, 32, 5)}
    ${box('a-wood2', 24, 108, 310, 7)}${box('a-wood', 32, 115, 294, 6)}${box('a-wood3', -200, 124, 758, 4)}
  </svg>`;
}
