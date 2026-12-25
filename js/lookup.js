// Book details and covers come from Open Library (openlibrary.org), which needs no account or key.
import { toIsbn13 } from './books.js';

const API = 'https://openlibrary.org';
const COVERS = 'https://covers.openlibrary.org/b/id';
const FIELDS = 'key,title,author_name,first_publish_year,cover_i,number_of_pages_median';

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

const fromSearch = (d) => ({
  title: d.title, author: (d.author_name || []).slice(0, 2).join(', '),
  year: d.first_publish_year || null, pages: d.number_of_pages_median || null,
  isbn: '', coverUrl: d.cover_i > 0 ? `${COVERS}/${d.cover_i}-M.jpg` : '',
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
