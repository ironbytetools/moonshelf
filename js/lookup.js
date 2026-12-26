// Book details and covers come from Open Library (openlibrary.org), which needs no account or key.
import { toIsbn13, span, findDuplicate } from './books.js';

const API = 'https://openlibrary.org';
const COVERS = 'https://covers.openlibrary.org/b/id';
const FIELDS = 'key,title,author_name,first_publish_year,cover_i,number_of_pages_median,series_key,series_name,series_position';

async function ask(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error(`catalogue ${res.status}`);
  return res.json();
}

// Connections to the catalogue sometimes drop or hang. When one fails, or is quiet for a while,
// another is tried alongside it and the first good answer wins.
export function getJson(url, { tries = 4, patience = 2500 } = {}) {
  return new Promise((resolve, reject) => {
    let started = 0, failed = 0, done = false, timer;
    const attempt = () => {
      clearTimeout(timer);
      if (done || started === tries) return;
      started += 1;
      timer = setTimeout(attempt, patience);
      ask(url).then((data) => { done = true; clearTimeout(timer); resolve(data); }, (e) => {
        failed += 1;
        if (done) return;
        if (failed === tries || /catalogue 4/.test(e.message)) { done = true; clearTimeout(timer); reject(e); } else if (failed === started) { clearTimeout(timer); timer = setTimeout(attempt, 300); }
      });
    };
    attempt();
  });
}

// The catalogue lists every series a book belongs to. A numbered place in one says the most.
function seriesOf(d) {
  const places = (d.series_key || []).map((key, i) => ({ key, name: d.series_name?.[i], position: d.series_position?.length === d.series_key.length ? d.series_position[i] : '' })).filter((s) => s.name);
  return places.find((s) => /^\d/.test(s.position) && span(s.position)) || places[0] || null;
}

const fromSearch = (d) => ({
  title: d.title, author: (d.author_name || []).slice(0, 2).join(', '),
  year: d.first_publish_year || null, pages: d.number_of_pages_median || null,
  isbn: '', coverUrl: d.cover_i > 0 ? `${COVERS}/${d.cover_i}-M.jpg` : '',
  series: seriesOf(d),
});

export async function searchBooks(query) {
  const data = await getJson(`${API}/search.json?q=${encodeURIComponent(query)}&fields=${FIELDS}&limit=20`);
  return (data.docs || []).filter((d) => d.title).map(fromSearch);
}

export async function findByIsbn(raw) {
  const isbn = toIsbn13(raw);
  if (!isbn) return null;
  const key = `ISBN:${isbn}`;
  // Both are asked at once: the first knows the exact edition, the second knows more books but can take seconds.
  const wider = getJson(`${API}/search.json?q=isbn:${isbn}&fields=${FIELDS}&limit=1`);
  wider.catch(() => {});
  let hit;
  try { hit = (await getJson(`${API}/api/books?bibkeys=${key}&jscmd=data&format=json`))[key]; } catch { /* the wider search may still answer */ }
  if (hit?.title) {
    return {
      isbn, title: hit.title, author: (hit.authors || []).map((a) => a.name).slice(0, 2).join(', '),
      year: +(/\d{4}/.exec(hit.publish_date || '')?.[0]) || null, pages: hit.number_of_pages || null,
      coverUrl: (hit.cover?.medium || '').replace(/^http:/, 'https:'),
    };
  }
  const data = await wider;
  return data.docs?.[0]?.title ? { ...fromSearch(data.docs[0]), isbn } : null;
}

// Which series a saved book belongs to, or null. Throws when the catalogue can't be reached.
export async function findSeries(book) {
  if (book.isbn) {
    const d = (await getJson(`${API}/search.json?q=isbn:${book.isbn}&fields=${FIELDS}&limit=1`)).docs?.[0];
    if (d && seriesOf(d)) return seriesOf(d);
  }
  // Some editions are filed apart from the main entry, so the title gets a try as well.
  const hits = await searchBooks(`${book.title} ${book.author.split(',')[0]}`.trim());
  return hits.find((h) => h.series && findDuplicate([book], { ...h, isbn: '' }))?.series || null;
}

// The numbered books of a series, in order. Box sets and unnamed future books are left out.
export async function seriesBooks(key) {
  const data = await getJson(`${API}/search.json?q=series_key:${encodeURIComponent(key)}&fields=${FIELDS},edition_count&limit=100`);
  const best = new Map();
  for (const d of data.docs || []) {
    const i = (d.series_key || []).indexOf(key);
    const position = d.series_position?.length === d.series_key?.length ? d.series_position[i] : '';
    const s = span(position);
    if (!s || s[0] !== s[1] || !d.title || /^untitled\b/i.test(d.title)) continue;
    if (!(best.get(s[0])?.edition_count >= (d.edition_count || 0))) best.set(s[0], d);
  }
  return [...best].sort((a, b) => a[0] - b[0]).map(([n, d]) => {
    const i = d.series_key.indexOf(key);
    return { ...fromSearch(d), position: String(n), series: { key, name: d.series_name?.[i] || '', position: String(n) } };
  });
}

// Books like this one: popular books in the catalogue that share its subjects, closest first.
const VAGUE = /^(fiction|general|historical|literary|drama|novels?|literature|adaptations|textbooks|english_literature|american_literature|large_type_books|new_york_times.*|nyt.*|serie.*|open_library.*|accessible_book|protected_daisy|in_library|form.*|juvenile_fiction|fiction,?_+general|.*(translation|language|specimen|coloring|criticism).*|.*\d.*)$/;
const LATIN = /^[\p{Script=Latin}\p{N}\p{P}\p{S}\s]+$/u;
export async function relatedBooks(book, owned = []) {
  const q = book.isbn ? `isbn:${book.isbn}` : `${book.title} ${book.author.split(',')[0]}`;
  const find = async (query) => (await getJson(`${API}/search.json?q=${encodeURIComponent(query.trim())}&fields=key,title,author_name,subject_key&limit=1`)).docs?.[0];
  let self = await find(q);
  if (book.isbn && !(self?.subject_key?.length > 3)) self = (await find(`${book.title} ${book.author.split(',')[0]}`)) || self;
  const subjects = (self?.subject_key || []).filter((s) => !VAGUE.test(s) && /^[a-z0-9_\-()'&.,]+$/.test(s)).slice(0, 25);
  if (!subjects.length) return [];
  const query = `subject_key:(${subjects.map((s) => `"${s}"`).join(' OR ')}) AND readinglog_count:[400 TO *] AND language:eng`;
  const { docs = [] } = await getJson(`${API}/search.json?q=${encodeURIComponent(query)}&lang=en&fields=${FIELDS},editions,editions.title&limit=40`);
  const authors = new Set(), out = [];
  for (const d of docs) {
    const hit = fromSearch(d), english = d.editions?.docs?.[0]?.title;
    if (!LATIN.test(hit.title) || (english && english.split(' ')[0].toLowerCase() !== hit.title.split(' ')[0].toLowerCase())) hit.title = english || '';
    const place = span(hit.series?.position);
    // The first of a series is the way in, and one book per author keeps the row varied.
    if (d.key === self.key || !hit.title || !hit.coverUrl || (place && place[0] > 1) || authors.has(hit.author) || findDuplicate([book], hit) || findDuplicate(owned, hit)) continue;
    authors.add(hit.author);
    out.push({ ...hit, work: d.key });
    if (out.length === 10) break;
  }
  return out;
}

// What a book is about, as plain text.
export async function describe(work) {
  if (!/^\/works\/OL\d+W$/.test(work)) return '';
  const d = (await getJson(`${API}${work}.json`)).description;
  return String(d?.value ?? d ?? '').split(/\n-{3,}|\(\[source|\[source|\n\*{3}/i)[0].replace(/\[([^\]]+)\](\([^)]*\)|\[\d+\])/g, '$1').replace(/[*_]{1,3}/g, '').trim().slice(0, 1500);
}
