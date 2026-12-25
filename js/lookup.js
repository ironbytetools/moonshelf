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
