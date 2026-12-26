// Pure book logic: no DOM, no storage, so it can be tested on its own.

export const STATUSES = { want: 'To read', reading: 'Reading', finished: 'Finished', stopped: 'Set aside' };

// What "Add" means on the scan and search screens.
export const ADD_AS = {
  want: { label: 'To read', status: 'want', owned: true },
  reading: { label: 'Reading now', status: 'reading', owned: true },
  finished: { label: 'Already read', status: 'finished', owned: true },
  wish: { label: 'Wishlist', status: 'want', owned: false },
};

export const FILTERS = {
  all: { label: 'On my shelf', test: (b) => b.owned },
  want: { label: 'To read', test: (b) => b.owned && b.status === 'want' },
  reading: { label: 'Reading', test: (b) => b.status === 'reading' },
  finished: { label: 'Finished', test: (b) => b.status === 'finished' },
  lent: { label: 'Lent out', test: (b) => Boolean(b.lentTo) },
  wish: { label: 'Wishlist', test: (b) => !b.owned && b.status === 'want' },
  every: { label: 'Everything', test: () => true },
};

export function today(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function toIsbn13(raw) {
  const s = String(raw ?? '').replace(/[\s-]/g, '').toUpperCase();
  if (/^97[89]\d{10}$/.test(s)) return check13(s.slice(0, 12)) === s[12] ? s : null;
  if (/^\d{9}[\dX]$/.test(s)) {
    const sum = [...s].reduce((t, c, i) => t + (c === 'X' ? 10 : +c) * (10 - i), 0);
    if (sum % 11) return null;
    const body = '978' + s.slice(0, 9);
    return body + check13(body);
  }
  return null;
}
function check13(twelve) {
  const sum = [...twelve].reduce((t, c, i) => t + c * (i % 2 ? 3 : 1), 0);
  return String((10 - (sum % 10)) % 10);
}

export function newBook(found, addAs = 'want') {
  const as = ADD_AS[addAs];
  const now = Date.now();
  return {
    id: crypto.randomUUID(),
    title: found.title, author: found.author || '', isbn: found.isbn || '',
    year: found.year || null, pages: found.pages || null,
    cover: '', color: '', status: as.status, owned: as.owned,
    page: 0, rating: 0, notes: '', lentTo: '', lentOn: '',
    startedOn: as.status === 'reading' ? today() : '', finishedOn: '',
    series: cleanSeries(found.series), quotes: [], shelves: [], sessions: [],
    added: now, updated: now,
  };
}

export function changeStatus(book, status) {
  const next = { ...book, status };
  if (status === 'reading' && !next.startedOn) next.startedOn = today();
  if (status === 'finished') {
    if (!next.finishedOn) next.finishedOn = today();
    if (next.pages) next.page = next.pages;
  }
  return next;
}

const plain = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim();
const surname = (author) => plain(author.split(',')[0]).split(' ').pop();
const byTitle = (b) => plain(b.title).replace(/^(the|an|a) /, '');

export function findDuplicate(books, found) {
  return books.find((b) => (found.isbn && b.isbn === found.isbn)
    || (plain(b.title) === plain(found.title) && plain(b.title) !== '' && surname(b.author) === surname(found.author || '')));
}

export const SORTS = {
  added: { label: 'Newest first', cmp: (a, b) => b.added - a.added },
  title: { label: 'Title', cmp: (a, b) => byTitle(a).localeCompare(byTitle(b)) },
  author: { label: 'Author', cmp: (a, b) => surname(a.author).localeCompare(surname(b.author)) || byTitle(a).localeCompare(byTitle(b)) },
  rating: { label: 'Favourites first', cmp: (a, b) => b.rating - a.rating || b.added - a.added },
};

// A filter is one of the built-in ones, or "shelf:" and the name of a shelf she made.
export const filterTest = (filter) => (filter.startsWith('shelf:') ? (b) => Boolean(b.shelves?.includes(filter.slice(6))) : FILTERS[filter].test);
// Shelves can be empty, so their names are kept in the settings; books restored from a backup may bring more.
export const shelfNames = (books, kept) => [...new Set([...kept, ...books.flatMap((b) => b.shelves || [])])];

export function select(books, { filter, sort, query }) {
  const words = plain(query).split(' ').filter(Boolean);
  // A search looks through everything, so a wishlist book is never "missing".
  const test = words.length ? (b) => { const hay = plain(`${b.title} ${b.author} ${b.notes} ${b.lentTo} ${b.isbn} ${b.series?.name || ''} ${(b.quotes || []).map((q) => q.text).join(' ')}`); return words.every((w) => hay.includes(w)); } : filterTest(filter);
  return books.filter(test).sort(SORTS[sort].cmp);
}

export function yearSummary(books, year) {
  const done = books.filter((b) => b.status === 'finished' && b.finishedOn.startsWith(`${year}-`))
    .sort((a, b) => a.finishedOn.localeCompare(b.finishedOn));
  const months = [];
  for (const b of done) {
    const m = +b.finishedOn.slice(5, 7);
    if (months.at(-1)?.month !== m) months.push({ month: m, books: [] });
    months.at(-1).books.push(b);
  }
  const rated = done.filter((b) => b.rating);
  return {
    count: done.length, months,
    pages: done.reduce((t, b) => t + (b.pages || 0), 0),
    rating: rated.length ? rated.reduce((t, b) => t + b.rating, 0) / rated.length : 0,
  };
}

// --- Choosing the next read ------------------------------------------------
// Books she owns, has at home and hasn't started. Within a series only the earliest one waits its turn.
export function nextReads(books) {
  const waiting = books.filter((b) => b.owned && b.status === 'want' && !b.lentTo);
  const at = (b) => span(b.series?.position)?.[0] ?? Infinity;
  return waiting.filter((b) => !b.series || !waiting.some((o) => o !== b && o.series && plain(o.series.name) === plain(b.series.name) && at(o) < at(b)));
}

// --- Series ---------------------------------------------------------------
// book.series is { key, name, position }, null when the book is not in a series,
// and undefined until the catalogue has been asked.
// A position is "2", "2.5", or "1-4" for a box set.
export function span(position) {
  const m = /^(\d{1,4}(?:\.\d{1,2})?)(?:\s*[-–]\s*(\d{1,4}(?:\.\d{1,2})?))?$/.exec(String(position ?? '').trim());
  if (!m) return null;
  const from = +m[1], to = m[2] === undefined ? from : +m[2];
  return to >= from ? [from, to] : null;
}
export function cleanSeries(s) {
  if (s === undefined) return undefined;
  const name = text(s?.name, 200).trim();
  if (!name) return null;
  return { key: /^OL\d+L$/.test(s.key) ? s.key : '', name, position: span(s.position) ? String(s.position).trim() : '' };
}
export const seriesId = (name) => plain(name) || String(name);

export function seriesGroups(books) {
  const groups = new Map();
  for (const b of books) {
    if (!b.series) continue;
    const id = seriesId(b.series.name);
    if (!groups.has(id)) groups.set(id, { id, name: b.series.name, key: '', books: [] });
    const g = groups.get(id);
    g.key ||= b.series.key;
    g.books.push(b);
  }
  return [...groups.values()].sort((a, b) => byTitle({ title: a.name }).localeCompare(byTitle({ title: b.name })));
}

// One row per book of the series: { position, title, author, book, found }. A row without a book is missing.
export function seriesRows(group, volumes, books) {
  const ownedFirst = [...group.books].sort((a, b) => b.owned - a.owned);
  const known = new Set(volumes.map((v) => plain(v.title)));
  const used = new Set();
  const rows = volumes.map((v) => {
    const n = +v.position;
    const book = ownedFirst.find((b) => plain(b.title) === plain(v.title))
      || ownedFirst.find((b) => { const s = span(b.series.position); return s && s[0] <= n && n <= s[1] && !known.has(plain(b.title)); })
      || findDuplicate(books, v);
    if (book) used.add(book.id);
    return { position: v.position, title: v.title, author: v.author, book, found: v };
  });
  for (const b of group.books) if (!used.has(b.id)) rows.push({ position: b.series.position, title: b.title, author: b.author, book: b });
  if (!volumes.length) {
    // The full list isn't known, but a gap between two numbers still shows a missing book.
    const spans = group.books.map((b) => span(b.series.position)).filter(Boolean);
    const last = Math.min(60, Math.max(0, ...spans.map((s) => s[1])));
    for (let n = 1; n < last; n++) if (!spans.some((s) => s[0] <= n && n <= s[1])) rows.push({ position: String(n), title: `Book ${n}`, author: '' });
  }
  const at = (r) => span(r.position)?.[0] ?? Infinity;
  return rows.sort((a, b) => (at(a) === at(b) ? 0 : at(a) - at(b)));
}

// --- Reading time and the year -------------------------------------------
export const minutesRead = (books, when = '') => books.reduce((t, b) => t + (b.sessions || []).reduce((n, s) => n + (s.on.startsWith(when) ? s.min : 0), 0), 0);
export const sayMinutes = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60} min` : ''}`);

export function yearRecap(books, year) {
  const y = yearSummary(books, year), done = y.months.flatMap((m) => m.books);
  const authors = new Map();
  for (const b of done) if (b.author) { const a = b.author.split(',')[0]; authors.set(a, (authors.get(a) || 0) + 1); }
  const top = [...authors].sort((a, b) => b[1] - a[1])[0];
  const busiest = [...y.months].sort((a, b) => b.books.length - a.books.length)[0];
  return {
    ...y, books: done, minutes: minutesRead(books, `${year}-`),
    favourite: [...done].sort((a, b) => b.rating - a.rating)[0] || null,
    author: top?.[1] > 1 ? { name: top[0], count: top[1] } : null,
    busiest: busiest?.books.length > 1 ? { month: busiest.month, count: busiest.books.length } : null,
    longest: [...done].sort((a, b) => (b.pages || 0) - (a.pages || 0))[0] || null,
  };
}

// --- Backup files ---------------------------------------------------------
export const makeBackup = (books, settings) => ({ app: 'moonshelf', version: 1, savedOn: today(), settings, books });

const text = (v, max = 500) => (typeof v === 'string' ? v.slice(0, max) : '');
const whole = (v) => (Number.isFinite(v) && v > 0 ? Math.round(v) : 0);
const date = (v) => (/^\d{4}-\d\d-\d\d$/.test(v) ? v : '');

const list = (v) => (Array.isArray(v) ? v.slice(0, 5000) : []);
export const shelfName = (v) => text(v, 40).replace(/\s+/g, ' ').trim();

export function cleanBook(b) {
  if (!b || typeof b !== 'object' || !text(b.title).trim()) return null;
  return {
    id: /^[\w-]{8,64}$/.test(b.id) ? b.id : crypto.randomUUID(),
    title: text(b.title), author: text(b.author), isbn: toIsbn13(b.isbn) || '',
    year: whole(b.year) || null, pages: whole(b.pages) || null,
    cover: /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$|^https:\/\/covers\.openlibrary\.org\/[\w/.-]+$/.test(b.cover) ? b.cover : '',
    color: /^#[0-9a-f]{6}$/i.test(b.color) ? b.color : '',
    status: Object.hasOwn(STATUSES, b.status) ? b.status : 'want', owned: b.owned !== false,
    page: whole(b.page), rating: Math.min(5, whole(b.rating)), notes: text(b.notes, 20000),
    lentTo: text(b.lentTo), lentOn: date(b.lentOn), startedOn: date(b.startedOn), finishedOn: date(b.finishedOn),
    series: cleanSeries(b.series),
    quotes: list(b.quotes).filter(Boolean).map((q) => ({ id: typeof q.id === 'string' && /^[\w-]{8,64}$/.test(q.id) ? q.id : crypto.randomUUID(), text: text(q.text, 2000).trim(), page: whole(q.page) })).filter((q) => q.text),
    shelves: [...new Set(list(b.shelves).map(shelfName).filter(Boolean))],
    sessions: list(b.sessions).map((s) => ({ on: date(s?.on), min: Math.min(1440, whole(s?.min)) })).filter((s) => s.on && s.min),
    added: whole(b.added) || Date.now(), updated: whole(b.updated) || Date.now(),
  };
}

// Restoring never deletes. Where both sides hold a book, the later edit wins.
export function mergeBackup(books, file) {
  if (file?.app !== 'moonshelf' || !Array.isArray(file.books)) throw new Error('not-a-backup');
  if (file.version > 1) throw new Error('newer-backup');
  const mine = new Map(books.map((b) => [b.id, b]));
  const changed = file.books.map(cleanBook).filter((b) => b && !(mine.get(b.id)?.updated >= b.updated));
  return changed;
}
