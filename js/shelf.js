// Works out which books and keepsakes stand on which shelf. No DOM, so it can be tested on its own.
export const hash = (s) => [...s].reduce((h, c) => (h * 31 + c.codePointAt(0)) >>> 0, 7);
export const SPINE = 38, PER_STEP = 8, GAP = 2, KEEP_GAP = 12;
export const spineWidth = (b) => Math.round(SPINE + (b.pages ? Math.min(3, Math.max(0, (b.pages - 150) / 200)) : 1) * PER_STEP);

// keeps: [{ id, w }]. One keepsake is offered a place on each shelf, on alternating sides,
// then any room left over is filled, and shelves are added until everything has a place.
export function packShelf(books, width, keeps = [], minRows = 1) {
  const rows = [], left = [...books], spare = [...keeps];
  while (left.length || spare.length || rows.length < minRows) {
    const row = { books: [], start: [], end: [] };
    let room = width;
    const place = (side) => { const k = spare.shift(); row[side].push(k); room -= k.w + KEEP_GAP; };
    if (spare.length && spare[0].w + KEEP_GAP <= room) place(rows.length % 2 ? 'start' : 'end');
    while (left.length && (spineWidth(left[0]) + GAP <= room || !(row.books.length || row.start.length || row.end.length))) {
      room -= spineWidth(left[0]) + GAP;
      row.books.push(left.shift());
    }
    while (spare.length && spare[0].w + KEEP_GAP <= room) place('end');
    if (!row.books.length && !row.start.length && !row.end.length && spare.length) spare.shift(); // wider than any shelf
    rows.push(row);
  }
  return rows;
}

// A spine holds two short lines. A title that starts with its series drops that part, then long ones are cut at a word.
export function spineTitle(full, series = '', perLine = 20) {
  const rest = series && full.toLowerCase().startsWith(`${series.toLowerCase()} `) ? full.slice(series.length).replace(/^[\s:,–-]*(and the |and |the )?/i, '') : '';
  const title = (rest.length > 3 ? rest[0].toUpperCase() + rest.slice(1) : full).replace(/’/g, "'"); // a curly apostrophe leaves a wide gap when turned on its side
  if (title.length <= perLine * 1.9) return title;
  const words = title.split(/\s+/);
  let out = '';
  for (const w of words) { if ((out + w).length > perLine * 1.8) break; out += `${out ? ' ' : ''}${w}`; }
  return `${(out || title.slice(0, perLine * 1.8)).replace(/[,;:–-]+$/, '')}…`;
}
