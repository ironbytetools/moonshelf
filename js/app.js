import * as db from './db.js';
import { STATUSES, ADD_AS, FILTERS, SORTS, today, toIsbn13, newBook, changeStatus, findDuplicate, select, yearSummary, makeBackup, mergeBackup, nextReads, filterTest, shelfNames, shelfName, minutesRead, sayMinutes, yearRecap, cleanSeries, seriesId, seriesGroups, seriesRows, span } from './books.js';
import { searchBooks, findByIsbn, findSeries, seriesBooks, relatedBooks, describe } from './lookup.js';
import { spineColor, inkOn, coverFromBlob, coverFromUrl } from './covers.js';
import { startCamera, readPhoto } from './scanner.js';
import { KEEPSAKES, keepsake, moon, windowScene, ledge, seasonOf } from './art.js';
import { drawRecap } from './recap.js';
import { packShelf, spineWidth, spineTitle, hash } from './shelf.js';
import { CHALLENGES, MONTHLY, monthly, progressOf, newlyEarned, cleanEarned, libraryNow } from './rewards.js';

const APP_VERSION = '1.7';
const $ = (sel, root = document) => root.querySelector(sel);
const view = $('#view'), sheet = $('#sheet');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const icon = (n, size = 'md', cls = '') => `<svg class="icon icon-${size} ${cls}" aria-hidden="true"><use href="gridiron/icons.svg#i-${n}"/></svg>`;
const plural = (n, one, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

const STATUS_ICON = { want: 'bookmark-simple', reading: 'book-open', finished: 'check-circle', stopped: 'pause' };
const DEFAULTS = { name: '', theme: 'auto', view: 'spines', sort: 'added', goal: 0, addAs: 'want', lastBackup: '', started: false, waiting: [], earned: {}, away: [], shelves: [], session: null, seasons: 'north' };

let books = [];
let settings = { ...DEFAULTS };
const ui = { tab: 'library', filter: 'all', query: '', finding: false, year: new Date().getFullYear() };
const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const onIPhone = /iPhone|iPad|iPod/.test(navigator.userAgent);

// ---------------------------------------------------------------- saving
async function saveSettings(patch) {
  Object.assign(settings, patch);
  await guard(db.setSetting('settings', settings));
}
async function saveBook(book) {
  book.updated = Date.now();
  const old = books.find((b) => b.id === book.id);
  if (old) books[books.indexOf(old)] = book; else books.push(book);
  try { await guard(db.putBook(book)); } catch (e) {
    if (!old) books = books.filter((b) => b !== book);
    throw e;
  }
}
async function dropBook(id) {
  await guard(db.deleteBook(id));
  books = books.filter((b) => b.id !== id);
}
async function guard(promise) {
  try { return await promise; } catch (e) {
    console.error(e);
    notify('danger', 'That was not saved', 'Your phone may be out of space. Free some up, then try again.');
    throw e;
  }
}

function notify(kind, title, msg = '', action) {
  const el = document.createElement('div');
  el.className = `toast t-${kind}`;
  const ic = { success: 'check-circle', info: 'info', warning: 'warning', danger: 'x-circle' }[kind];
  el.innerHTML = `${icon(ic)}<div class="t-body"><div class="t-title">${esc(title)}</div>${msg ? `<div class="t-msg">${esc(msg)}</div>` : ''}</div>
    ${action ? `<button class="btn">${esc(action.label)}</button>` : ''}`;
  if (action) $('.btn', el).onclick = () => { el.remove(); action.run(); };
  const region = $('#toasts');
  region.replaceChildren(el);
  // Reopening lifts the message above any open sheet.
  if (region.matches(':popover-open')) region.hidePopover();
  region.showPopover();
  if (!action?.stay) setTimeout(() => el.remove(), action ? 9000 : 4500);
}

const season = () => seasonOf(new Date(), settings.seasons);
function applyTheme() {
  const auto = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  document.documentElement.dataset.theme = settings.theme === 'auto' ? auto : settings.theme;
  document.documentElement.dataset.season = season();
  $('meta[name=theme-color]').content = getComputedStyle(document.documentElement).getPropertyValue('--color-bg-base').trim();
}

// ---------------------------------------------------------------- pieces
const libraryName = () => {
  const n = settings.name.trim();
  return n ? `${n}${/s$/i.test(n) ? '’' : '’s'} Moonshelf` : 'Moonshelf';
};
const paint = (b) => { const c = spineColor(b); return `--spine:${c};--ink:${inkOn(c)}`; };
const cover = (b, cls = '') => (b.cover
  ? `<img class="cover ${cls}" src="${esc(b.cover)}" alt="" style="${paint(b)}">`
  : `<span class="cover blank ${cls}" style="${paint(b)}" aria-hidden="true">${esc(b.title)}</span>`);
const badge = (b) => (b.lentTo ? `<span class="badge warning">${icon('hand-heart', 'sm')}Lent to ${esc(b.lentTo)}</span>`
  : !b.owned && b.status === 'want' ? `<span class="badge accent">${icon('heart', 'sm')}Wishlist</span>`
    : `<span class="badge">${icon(STATUS_ICON[b.status], 'sm')}${STATUSES[b.status]}</span>`);
const progress = (b) => (b.pages ? Math.min(100, Math.round((b.page / b.pages) * 100)) : 0);
const bar = (pct, label) => `<div class="progress" role="progressbar" aria-label="${esc(label)}" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><div style="width:${pct}%"></div></div>`;

const px = (name) => parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name));
function spine(b) {
  const h = hash(b.title), title = spineTitle(b.title, b.series?.name);
  return `<li><button class="spine deco-${h % 5}${title.length > 18 ? ' long' : ''}" data-act="open" data-id="${b.id}" style="${paint(b)};--thick:${spineWidth(b)}px;--tall:${(h >> 4) % 4}" aria-label="${esc(b.title)}${b.author ? ` by ${esc(b.author)}` : ''}, ${STATUSES[b.status]}">
    ${b.status === 'reading' ? icon('bookmark-simple-fill', 'md', 'mark') : ''}<b>${esc(title)}</b></button></li>`;
}
const keepButton = (k) => `<button class="keep" data-act="keepsake" data-id="${k.id}" style="--w:${k.w}px" aria-label="${esc(CHALLENGES.find((c) => c.id === k.id).name)}">${keepsake(k.id)}</button>`;
function bookcase(list, { keeps = [], lights = false, minRows = 1, top = false } = {}) {
  const width = Math.min(px('--w-page'), document.documentElement.clientWidth) - 2 * px('--space-4') - 2 * px('--w-side') - 2 * px('--space-2');
  const side = (ks) => (ks.length ? `<div class="keeps">${ks.map(keepButton).join('')}</div>` : '');
  return `<div class="bookcase${lights ? ' lit' : ''}">${top ? ledge(season()) : ''}${lights ? `<div class="garland" aria-hidden="true">${keepsake('lights').repeat(6)}</div>` : ''}${packShelf(list, width, keeps, minRows).map((row) => `<div class="plank">${side(row.start)}<ul>${row.books.map(spine).join('')}</ul>${side(row.end)}</div>`).join('')}</div>`;
}
const myKeepsakes = () => CHALLENGES.filter((c) => settings.earned[c.id] && !settings.away.includes(c.id));
const coverTile = (b) => `<li><button class="coverbtn" data-act="open" data-id="${b.id}">${cover(b)}<span class="t">${esc(b.title)}</span><span class="clip muted">${esc(b.author)}</span>${badge(b)}</button></li>`;
const shelfOf = (list, extras) => (settings.view === 'spines' ? bookcase(list, extras) : `<ul class="covers">${list.map(coverTile).join('')}</ul>`);

// ---------------------------------------------------------------- screens
function render() {
  document.title = libraryName();
  $('#tabs').hidden = !settings.started;
  document.querySelectorAll('.tabbtn').forEach((b) => (b.dataset.tab === ui.tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  if (!settings.started) view.innerHTML = onIPhone && !installed && !ui.browseAnyway ? installHtml() : welcomeHtml();
  else if (ui.tab === 'year') view.innerHTML = yearHtml();
  else if (ui.tab === 'series') view.innerHTML = seriesPage();
  else if (ui.tab === 'rewards') view.innerHTML = rewardsHtml();
  else { view.innerHTML = libraryHtml(); renderShelf(); }
}

// Safari and the Home Screen app keep separate storage, so books must only be added after installing.
const installHtml = () => `<div class="welcome">
  <h1>Put Moonshelf on your Home Screen</h1>
  <p class="muted">It opens like any other app and works without a signal.</p>
  <ol class="steps panel">
    <li>Tap ${icon('export')} <strong>Share</strong> in Safari. If you can’t see it, tap the <strong>•••</strong> button first.</li>
    <li>Scroll down and tap ${icon('plus-square')} <strong>Add to Home Screen</strong>.</li>
    <li>Tap <strong>Add</strong>, then open Moonshelf from its new icon.</li>
  </ol>
  <button class="btn wide" data-act="browse-anyway">Look around in Safari first</button>
  <p class="small muted">Books you add in Safari won’t appear in the Home Screen app.</p></div>`;

const welcomeHtml = () => `<form class="welcome" data-form="welcome">
  <div class="scenery">${windowScene(season())}</div>
  <h1>Every book you own, in your pocket</h1>
  <p class="muted">Scan the barcodes on your shelves, keep track of what you’re reading, and never buy the same book twice.</p>
  <label class="field-group"><span class="field-label">Whose Moonshelf is this?</span>
    <input class="input" name="name" autocomplete="given-name" autocapitalize="words" maxlength="40" placeholder="First name"></label>
  <button class="btn btn-primary wide">Open Moonshelf</button>
  <button type="button" class="btn wide" data-act="restore">${icon('upload-simple')}Restore from a backup</button></form>`;

function libraryHtml() {
  const reading = books.filter((b) => b.status === 'reading').sort((a, b) => b.updated - a.updated);
  const unfinished = stack.filter((s) => s.state === 'unknown' || s.state === 'offline').length;
  const stale = books.length >= 10 && (!settings.lastBackup || Date.now() - Date.parse(settings.lastBackup) > 30 * 864e5);
  return `<header class="top"><div class="scenery">${windowScene(season())}</div><div class="row"><h1 class="grow">${esc(libraryName())}</h1>
      <button class="btn btn-icon btn-ghost" data-act="settings" aria-label="Settings">${icon('gear', 'lg')}</button></div></header>
    ${greeting()}${sessionPanel()}
    ${unfinished ? `<div class="banner info">${icon('barcode')}<div class="b-body"><div class="b-title">${plural(unfinished, 'scanned book')} to finish</div><div class="b-msg">${unfinished === 1 ? 'It was' : 'They were'} scanned but not found yet.</div></div><button class="btn" data-act="finish-stack">Finish</button></div>`
    : stale ? `<div class="banner info">${icon('info')}<div class="b-body"><div class="b-title">Back up your library</div><div class="b-msg">${settings.lastBackup ? 'It has been over a month.' : 'It lives only on this phone.'}</div></div><button class="btn" data-act="backup">Back up</button></div>` : ''}
    ${reading.some((b) => b.id !== settings.session?.id) ? `<section class="panel" aria-label="Reading now">${reading.filter((b) => b.id !== settings.session?.id).slice(0, 3).map((b) => `<div class="now"><button class="open" data-act="open" data-id="${b.id}">${cover(b, 'w-row')}<span class="grow"><strong class="clip">${esc(b.title)}</strong>
        <span class="small muted clip">${b.pages && !b.page ? `${plural(b.pages, 'page')} ahead` : b.pages ? `Page ${b.page} of ${b.pages}` : b.page ? `Page ${b.page}` : esc(b.author)}</span>${b.pages ? bar(progress(b), `Progress in ${b.title}`) : ''}</span></button>
        ${settings.session ? '' : `<button class="btn btn-icon" data-act="session" data-id="${b.id}" aria-label="Start the reading timer for ${esc(b.title)}">${icon('timer')}</button>`}<button class="btn btn-icon" data-act="open" data-id="${b.id}" data-focus="page" aria-label="Update page for ${esc(b.title)}">${icon('pencil-simple')}</button></div>`).join('')}</section>` : ''}
    ${books.length ? `<div class="choices"><button class="btn grow" data-act="next">${icon('shuffle')}Pick my next read</button><div class="row">
      <button class="btn btn-icon" data-act="find" aria-label="Search" aria-expanded="${ui.finding}" aria-pressed="${ui.finding}">${icon('magnifying-glass')}</button>
      <span class="btn btn-icon pick">${icon('arrows-down-up')}<select data-set="sort" aria-label="Sort by">${Object.entries(SORTS).map(([k, s]) => `<option value="${k}" ${settings.sort === k ? 'selected' : ''}>${s.label}</option>`).join('')}</select></span>
      ${settings.view === 'spines' ? `<button class="btn btn-icon" data-act="view" data-k="covers" aria-label="Show covers">${icon('squares-four')}</button>` : `<button class="btn btn-icon" data-act="view" data-k="spines" aria-label="Show spines">${icon('books')}</button>`}</div></div>
    ${ui.finding ? `<div class="adorn">${icon('magnifying-glass', 'sm', 'l')}<input class="input has-l" type="search" id="search" value="${esc(ui.query)}" placeholder="Search your books" aria-label="Search your books" enterkeyhint="search"></div>` : ''}
    <div class="filters" role="group" aria-label="Show">${Object.entries(FILTERS).map(([k, f]) => {
      const n = books.filter(f.test).length;
      return n || k === 'all' ? `<button class="btn" data-act="filter" data-k="${k}" aria-pressed="${ui.filter === k}">${f.label} <span class="count">${n}</span></button>` : '';
    }).join('')}${shelfNames(books, settings.shelves).map((n) => `<button class="btn" data-act="filter" data-k="${esc(`shelf:${n}`)}" aria-pressed="${ui.filter === `shelf:${n}`}">${esc(n)} <span class="count">${books.filter(filterTest(`shelf:${n}`)).length}</span></button>`).join('')}<button class="btn" data-act="shelf">${icon('plus')}New shelf</button></div>
    ${ui.filter.startsWith('shelf:') ? `<div class="row"><h2 class="grow clip">${esc(ui.filter.slice(6))}</h2><button class="btn" data-act="shelf" data-name="${esc(ui.filter.slice(6))}">${icon('pencil-simple')}Edit shelf</button></div>` : ''}` : ''}
    <section id="shelf" aria-label="Books"></section>`;
}

function renderShelf() {
  const list = select(books, { filter: ui.filter, sort: settings.sort, query: ui.query });
  let html;
  if (!books.length) html = `<div class="panel empty">${icon('barcode', 'lg', 'icon-accent')}<h2>Your shelves are ready</h2><p class="muted">Grab a book and point your camera at the barcode on the back. Your first one comes with a little gift.</p><button class="btn btn-primary" data-act="add">Scan your first book</button></div>${bookcase([], { minRows: 2, top: true })}`;
  else if (!list.length) html = `<div class="panel empty">${keepsake('telescope')}<h2>${ui.query ? 'No matches in your library' : 'Nothing here yet'}</h2><p class="muted">${ui.query ? `Nothing you’ve saved matches “${esc(ui.query)}”.` : ui.filter.startsWith('shelf:') ? 'Tap Edit shelf to choose the books that live here.' : `No books are marked “${FILTERS[ui.filter].label}”.`}</p>${ui.query ? '<button class="btn" data-act="find-new">Look it up to add it</button>' : ''}</div>`;
  else if (ui.query || ui.filter !== 'all') html = shelfOf(list);
  else {
    // Her keepsakes stand on the main shelf only, so searches and filters stay plain.
    const mine = myKeepsakes();
    html = shelfOf(list, { minRows: 2, top: true, lights: mine.some((c) => c.id === 'lights'), keeps: mine.filter((c) => c.id !== 'lights').map((c) => ({ id: c.id, w: KEEPSAKES[c.id].w })) });
  }
  $('#shelf').innerHTML = html;
}

function yearHtml() {
  const y = yearSummary(books, ui.year), thisYear = new Date().getFullYear(), minutes = minutesRead(books, `${ui.year}-`);
  const goal = ui.year === thisYear ? settings.goal : 0;
  const month = (m) => new Date(2000, m - 1, 1).toLocaleDateString(undefined, { month: 'long' });
  return `<header class="row"><button class="btn btn-icon" data-act="year" data-d="-1" aria-label="Previous year">${icon('caret-left')}</button><h1 class="grow" style="text-align:center">${ui.year}</h1>
      <button class="btn btn-icon" data-act="year" data-d="1" aria-label="Next year" ${ui.year >= thisYear ? 'disabled' : ''}>${icon('caret-right')}</button></header>
    <div class="stats${minutes ? ' even' : ''}"><div class="card"><span class="num">${y.count}</span><span class="meta">${y.count === 1 ? 'book' : 'books'} finished</span></div>
      <div class="card"><span class="num">${y.pages.toLocaleString()}</span><span class="meta">pages read</span></div>
      <div class="card"><span class="num">${y.rating ? y.rating.toFixed(1) : '–'}</span><span class="meta">average stars</span></div>${minutes ? `<div class="card"><span class="num">${sayMinutes(minutes)}</span><span class="meta">reading time</span></div>` : ''}</div>
    ${y.count ? `<button class="btn btn-primary wide" data-act="recap">${icon('image')}See my year in books</button>` : ''}
    ${ui.year === thisYear ? `<section class="panel stack">${goal ? `<div><div class="progress-meta"><span>${y.count >= goal ? 'Goal reached' : `${plural(goal - y.count, 'book')} to go`}</span><span>${y.count} of ${goal}</span></div>${bar(Math.min(100, Math.round((y.count / goal) * 100)), 'Reading goal')}</div>` : ''}
      <label class="row"><span class="grow">Reading goal for ${thisYear}</span><input class="input input-mono" style="width:calc(var(--control-h) * 2)" type="number" inputmode="numeric" min="0" max="999" data-set="goal" value="${settings.goal || ''}" placeholder="None"></label></section>` : ''}
    ${y.months.length ? y.months.map((m) => `<section class="stack"><h2>${month(m.month)} <span class="count">${m.books.length}</span></h2>${shelfOf(m.books)}</section>`).join('')
      : `<div class="panel empty">${keepsake('candle')}<h2>No finished books in ${ui.year}</h2><p class="muted">When you mark a book as finished, it lands here under the month you finished it.</p></div>`}`;
}

// ---------------------------------------------------------------- sheets
let onSheetClose = null;
function openSheet(title, body, { back, done = 'Done' } = {}) {
  $('#toasts .t-success')?.remove();
  onSheetClose?.();
  onSheetClose = null;
  sheet.setAttribute('aria-label', title);
  sheet.innerHTML = `<div class="bar">${back ? `<button class="btn btn-icon btn-ghost" data-act="${back}" aria-label="Back">${icon('arrow-left', 'lg')}</button>` : ''}<h2>${esc(title)}</h2><button class="btn" data-act="close">${done}</button></div><div class="body">${body}</div>`;
  window.DSPanel.open(sheet, { initial: '.bar h2' });
}
// Sheets that lead to one another keep a trail, so Back returns to where she came from.
let trail = [];
const steps = {
  book: ({ id, focus }) => showBook(id, focus),
  add: () => showAdd(),
  next: () => showNext(),
  series: ({ id }) => showSeries(id),
  found: ({ hit }) => showFound(hit),
  quote: ({ q }) => showQuote(q),
  quotes: () => showQuotes(),
  shelf: ({ draft }) => showShelf(draft),
  session: ({ id }) => showSession(id),
};
function visit(step) {
  const seen = trail.findIndex((t) => t.to === step.to && t.id === step.id);
  trail.length = seen < 0 ? trail.length : seen;
  trail.push(step);
  steps[step.to](step);
}
const isOpen = (to, id) => sheet.open && trail.at(-1)?.to === to && trail.at(-1).id === id;
const backTo = () => (trail.length > 1 ? 'back' : undefined);
sheet.addEventListener('close', () => { onSheetClose?.(); onSheetClose = null; current = null; trail = []; letSleep(); sheet.innerHTML = ''; render(); handOver(); });

// --- one book
let current = null;
let saveTimer = 0;
function flush() {
  if (!saveTimer) return;
  clearTimeout(saveTimer);
  saveTimer = 0;
  if (current) saveBook(current).catch(() => {});
}
const saveSoon = () => { clearTimeout(saveTimer); saveTimer = setTimeout(flush, 400); };

const openBook = (id, focus) => visit({ to: 'book', id, focus });
function showBook(id, focus) {
  flush();
  current = structuredClone(books.find((b) => b.id === id));
  openSheet('Book', bookHtml(current), { back: backTo() });
  onSheetClose = () => { relatedWatch?.disconnect(); flush(); };
  watchRelated();
  if (focus) $(`[data-f="${focus}"]`, sheet)?.focus();
}
function refreshBook() {
  const body = $('.body', sheet), top = body.scrollTop;
  body.innerHTML = bookHtml(current);
  $('#related').hidden = !$('#related').innerHTML;
  body.scrollTop = top;
  watchRelated();
}
const field = (label, f, attrs, value = current[f]) => `<label class="field-group"><span class="field-label">${label}</span><input class="input" data-f="${f}" value="${esc(value || '')}" ${attrs}></label>`;

const placeIn = (s) => (!span(s.position) ? '' : span(s.position)[0] === span(s.position)[1] ? `, book ${s.position}` : `, books ${s.position}`);
const seriesLine = (b) => (b.series ? `<button class="btn wide lead" data-act="series" data-id="${esc(seriesId(b.series.name))}">${icon('stack')}<span class="grow clip">${esc(b.series.name + placeIn(b.series))}</span>${icon('caret-right', 'sm')}</button>` : '');

function bookHtml(b) {
  const num = 'type="number" inputmode="numeric" min="0" max="20000"';
  return `<div class="hero">${cover(b, 'w-lg')}<div class="grow stack"><h2>${esc(b.title)}</h2><p>${esc(b.author) || '<span class="muted">Author not set</span>'}</p>
      <p class="small muted">${[b.year, b.pages && plural(b.pages, 'page')].filter(Boolean).join(', ')}</p></div></div>
    <div id="series-line" ${b.series ? '' : 'hidden'}>${seriesLine(b)}</div>
    <div class="four" role="group" aria-label="Status">${Object.entries(STATUSES).map(([k, label]) => `<button class="btn" data-act="status" data-k="${k}" aria-pressed="${b.status === k}">${icon(STATUS_ICON[k])}${label}</button>`).join('')}</div>
    ${b.status === 'reading' ? `<div class="stack"><div class="two">${field('I’m on page', 'page', num)}${field('Pages in the book', 'pages', num)}</div>${b.pages ? `<div id="prog">${bar(progress(b), 'Progress')}</div>` : ''}
      <button class="btn wide" data-act="session" data-id="${b.id}">${icon('timer')}${settings.session?.id === b.id ? 'Back to the reading timer' : 'Start the reading timer'}</button>${minutesRead([b]) ? `<p class="small muted centre">${sayMinutes(minutesRead([b]))} with this book so far</p>` : ''}</div>` : ''}
    <div class="field-group"><span class="field-label" id="rate">My rating</span><div class="stars" role="group" aria-labelledby="rate">${[1, 2, 3, 4, 5].map((n) => `<button class="btn btn-ghost ${n <= b.rating ? 'on' : ''}" data-act="rate" data-n="${n}" aria-pressed="${n === b.rating}" aria-label="${plural(n, 'star')}">${icon(n <= b.rating ? 'star-fill' : 'star', 'lg')}</button>`).join('')}</div></div>
    <label class="field-group"><span class="field-label">Notes</span><textarea class="textarea" data-f="notes" rows="4" placeholder="What stayed with you?">${esc(b.notes)}</textarea></label>
    <section class="stack"><h3>Favorite quotes</h3>${(b.quotes || []).map((q) => `<button class="quote" data-act="quote" data-id="${q.id}">${quoteText(q)}${q.page ? `<span class="small muted">Page ${q.page}</span>` : ''}</button>`).join('')}
      <button class="btn wide" data-act="quote">${icon('quotes')}Add a quote</button></section>
    <section class="stack"><h3>My shelves</h3><div class="wrap">${shelfNames(books, settings.shelves).map((n) => `<button class="btn" data-act="on-shelf" data-name="${esc(n)}" aria-pressed="${Boolean(b.shelves?.includes(n))}">${b.shelves?.includes(n) ? icon('check') : ''}<span class="clip">${esc(n)}</span></button>`).join('')}<button class="btn" data-act="shelf" data-with="${b.id}">${icon('plus')}New shelf</button></div></section>
    <div class="two">${field('Started', 'startedOn', 'type="date"')}${field('Finished', 'finishedOn', 'type="date"')}</div>
    <div class="panel stack"><label class="switch-row"><span>I own this book</span><button class="switch" role="switch" data-act="owned" aria-checked="${b.owned}" aria-label="I own this book"></button></label>
      ${b.owned ? `${field('Lent to', 'lentTo', 'maxlength="60" placeholder="Nobody" autocapitalize="words"')}${b.lentTo ? `<div class="row"><span class="grow small muted">${b.lentOn ? `Since ${esc(new Date(`${b.lentOn}T12:00`).toLocaleDateString(undefined, { dateStyle: 'medium' }))}` : ''}</span><button class="btn" data-act="returned">${icon('check')}It’s back</button></div>` : ''}` : ''}</div>
    <div class="two"><button class="btn" data-act="edit">${icon('pencil-simple')}Edit details</button>
      <button class="btn btn-danger" data-act="delete">${icon('trash')}Remove</button></div>
    <section class="stack related" id="related" aria-labelledby="related-title">${relatedHtml(b.id)}</section>`;
}

// --- related books: looked up when she scrolls down to them, then kept on the phone
const related = new Map(); // book id -> 'busy' | 'failed' | list of books
let relatedWatch = null;
function relatedHtml(id) {
  const now = related.get(id);
  if (Array.isArray(now) && !now.length) return '';
  const body = Array.isArray(now) ? `<ul class="carousel" tabindex="0" aria-labelledby="related-title">${now.map((r, i) => {
    const mine = findDuplicate(books, r);
    return `<li><button class="coverbtn" data-act="found" data-i="${i}">${webCover(r)}<span class="t">${esc(r.title)}</span><span class="clip muted">${esc(r.author)}</span>${mine ? `<span class="badge${mine.owned ? '' : ' accent'}">${icon(mine.owned ? 'check' : 'heart', 'sm')}${mine.owned ? 'On my shelf' : 'Wishlist'}</span>` : ''}</button></li>`;
  }).join('')}</ul>`
    : now === 'failed' ? '<div class="row"><p class="grow muted">These can’t be reached right now.</p><button class="btn" data-act="related-retry">Try again</button></div>'
      : `<p class="row muted" role="status">${icon('arrows-clockwise', 'md', 'spin')}Finding books like this…</p>`;
  return `<h3 id="related-title">You might also like</h3>${body}`;
}
const webCover = (r, cls = '') => (r.coverUrl ? `<img class="cover ${cls}" src="${esc(r.coverUrl)}" alt="" loading="lazy" data-title="${esc(r.title)}" style="${paint(r)}">` : cover({ ...r, cover: '' }, cls));
// A cover that can't be loaded becomes a plain one with the title on it.
document.addEventListener('error', (e) => {
  if (!e.target.dataset?.title) return;
  const plain = Object.assign(document.createElement('span'), { className: `${e.target.className} blank`, textContent: e.target.dataset.title });
  plain.setAttribute('aria-hidden', 'true');
  plain.style.cssText = e.target.style.cssText;
  e.target.replaceWith(plain);
}, true);
function watchRelated() {
  relatedWatch?.disconnect();
  const box = $('#related');
  if (!box) return;
  relatedWatch = new IntersectionObserver((seen) => {
    if (!seen.some((x) => x.isIntersecting)) return;
    relatedWatch.disconnect();
    if (current && !Array.isArray(related.get(current.id)) && related.get(current.id) !== 'busy') findRelated(current);
  }, { root: $('.body', sheet), rootMargin: '200px' });
  relatedWatch.observe(box);
}
async function findRelated(book) {
  const show = () => { if (current?.id === book.id && $('#related')) { const box = $('#related'); box.innerHTML = relatedHtml(book.id); box.hidden = !box.innerHTML; } };
  related.set(book.id, 'busy');
  show();
  const key = `related:${book.id}`;
  const kept = await db.getSetting(key).catch(() => null);
  if (Date.now() - kept?.at < 60 * 864e5) related.set(book.id, kept.list);
  else {
    try {
      const list = await relatedBooks(book, books.filter((b) => b.owned));
      related.set(book.id, list);
      db.setSetting(key, { at: Date.now(), list }).catch(() => {});
    } catch { related.set(book.id, kept?.list || 'failed'); }
  }
  show();
}
const blurbs = new Map();
function showFound(hit) {
  flush();
  current = null;
  const mine = findDuplicate(books, hit), about = blurbs.get(hit.work);
  openSheet('A book for you', `<div class="hero">${webCover(hit, 'w-lg')}<div class="grow stack"><h2>${esc(hit.title)}</h2><p>${esc(hit.author)}</p>
      <p class="small muted">${[hit.year, hit.pages && plural(hit.pages, 'page')].filter(Boolean).join(', ')}</p>${hit.series ? `<p class="small muted">${esc(hit.series.name + placeIn(hit.series))}</p>` : ''}</div></div>
    ${mine ? `<button class="btn wide" data-act="open" data-id="${mine.id}">${icon(mine.owned ? 'check' : 'heart')}${mine.owned ? 'On my shelf' : 'On my wishlist'}</button>`
    : `<div class="stack"><button class="btn btn-primary wide" data-act="take" data-k="wish">${icon('heart')}Add to my wishlist</button><button class="btn wide" data-act="take" data-k="want">${icon('plus')}I already own it</button></div>`}
    <section class="stack"><h3>What it’s about</h3><div class="prose" id="about">${aboutHtml(about)}</div></section>`, { back: backTo() });
  if (about === undefined) {
    describe(hit.work).then((text) => blurbs.set(hit.work, text), () => null).then((done) => { if (isOpen('found', hit.work)) $('#about').innerHTML = aboutHtml(done ? blurbs.get(hit.work) : null); });
  }
}
const aboutHtml = (text) => (text ? text.split(/\n\s*\n|\r\n\r\n/).map((para) => `<p>${esc(para)}</p>`).join('')
  : text === undefined ? `<p class="row muted">${icon('arrows-clockwise', 'md', 'spin')}Opening the book…</p>`
    : `<p class="muted">${text === null ? 'The description can’t be reached right now.' : 'The catalogue has no description for this one.'}</p>`);

function editHtml(b, isNew) {
  const v = (f) => esc(b[f] || '');
  return `<form class="stack" data-form="${isNew ? 'manual' : 'edit'}">
    <div class="hero">${b.id ? cover(b, 'w-lg') : ''}<label class="btn">${icon('camera')}${b.cover ? 'Change cover' : 'Add a cover photo'}<input class="sr-only" type="file" accept="image/*" data-file="cover"></label></div>
    <label class="field-group"><span class="field-label">Title</span><input class="input" name="title" required maxlength="300" value="${v('title')}" autocapitalize="words"></label>
    <label class="field-group"><span class="field-label">Author</span><input class="input" name="author" maxlength="300" value="${v('author')}" autocapitalize="words"></label>
    <div class="two"><label class="field-group"><span class="field-label">Pages</span><input class="input" name="pages" type="number" inputmode="numeric" min="0" max="20000" value="${v('pages')}"></label>
      <label class="field-group"><span class="field-label">Year</span><input class="input" name="year" type="number" inputmode="numeric" min="0" max="2100" value="${v('year')}"></label></div>
    <div class="two wide-left"><label class="field-group"><span class="field-label">Series</span><input class="input" name="series" maxlength="200" value="${esc(b.series?.name || '')}" placeholder="None" autocapitalize="words"></label>
      <label class="field-group"><span class="field-label">Book number</span><input class="input" name="position" inputmode="decimal" maxlength="9" value="${esc(b.series?.position || '')}"></label></div>
    <label class="field-group"><span class="field-label">ISBN</span><input class="input input-mono" name="isbn" inputmode="numeric" maxlength="20" value="${v('isbn')}"><span class="field-help">The number under the barcode. Leave it empty if there isn’t one.</span></label>
    ${isNew ? `<label class="field-group"><span class="field-label">Add as</span>${addAsHtml()}</label>` : ''}
    <p class="field-error" id="form-error" role="alert" hidden></p>
    <button class="btn btn-primary wide">${isNew ? 'Add book' : 'Save details'}</button></form>`;
}
const addAsHtml = () => `<span class="adorn"><select class="select" data-set="addAs">${Object.entries(ADD_AS).map(([k, a]) => `<option value="${k}" ${settings.addAs === k ? 'selected' : ''}>${a.label}</option>`).join('')}</select>${icon('caret-down', 'sm', 'r')}</span>`;
let draftCover = null;

// --- adding
// Scanning and searching run side by side, so each keeps its own turn number,
// and every book on offer has its own key.
const offers = new Map();
let offerKey = 0, scanNo = 0, searchNo = 0;
let stacking = false, lastQuery = '', manualFor = null;
function openAdd({ query = '', stacked = false } = {}) {
  stacking = stacked;
  lastQuery = query;
  // A new stack starts empty, apart from scanned books that still need details.
  trail = [];
  stack = stack.filter((s) => UNFINISHED.has(s.state));
  visit({ to: 'add' });
}
function showAdd() {
  flush();
  current = null;
  offers.clear();
  openSheet('Add books', `<div class="stack"><div class="btn-group fill" role="group" aria-label="How to scan"><button class="btn" data-act="mode" data-k="">One at a time</button><button class="btn" data-act="mode" data-k="stack">A whole stack</button></div>
      <label class="row"><span class="muted">Add as</span><span class="grow">${addAsHtml()}</span></label></div>
    <div class="cam" id="cam"><video playsinline muted aria-label="Camera"></video><div class="msg" id="cam-msg">Starting the camera…</div><div class="said" id="said" role="status" hidden></div></div>
    <div class="stack" data-for="one"><div id="scan" role="status"><p class="muted">Point the camera at the barcode on the back cover.</p></div></div>
    <div class="stack" data-for="stack"><div id="stack-count"></div><ul class="results" id="stack"></ul></div>
    <label class="btn wide" id="photo">${icon('camera')}Take a photo of the barcode<input class="sr-only" type="file" accept="image/*" capture="environment" data-file="barcode"></label>
    <div class="stack" data-for="one"><form class="field-group" data-form="search"><label class="field-label" for="q">Or search by title, author or ISBN</label><div class="row"><input class="input grow" type="search" id="q" name="q" value="${esc(lastQuery)}" enterkeyhint="search" autocomplete="off"><button class="btn btn-icon" aria-label="Search">${icon('magnifying-glass')}</button></div></form>
      <div id="results" role="status"></div>
      <button class="btn wide" data-act="manual">${icon('pencil-simple')}Type in the details myself</button></div>`);
  setMode(stacking);
  if (lastQuery) runSearch(lastQuery);
  let stop = null, closed = false;
  onSheetClose = () => { closed = true; stop?.(); };
  startCamera($('video', sheet), onScan).then((s) => {
    if (closed) return s();
    stop = s;
    $('#cam-msg').hidden = true;
  }).catch((e) => {
    if (closed) return;
    $('#cam').classList.add('off');
    $('#photo').hidden = false;
    $('#cam-msg').textContent = e.name === 'NotAllowedError'
      ? 'Camera access is off. Turn it on in Settings, or take a photo of the barcode below.'
      : 'The camera isn’t available here. Take a photo of the barcode below, or search instead.';
  });
}

function setMode(on) {
  stacking = on;
  sheet.querySelectorAll('[data-act=mode]').forEach((b) => b.setAttribute('aria-pressed', Boolean(b.dataset.k) === on));
  sheet.querySelectorAll('[data-for]').forEach((el) => { el.hidden = (el.dataset.for === 'stack') !== on; });
  // The photo is for when the live camera can't manage; with a stack it only shows if there is no camera.
  $('#photo').hidden = on && !$('#cam').classList.contains('off');
  $('#cam').classList.toggle('stay', on);
  $('#said').hidden = true;
  if (!on) return;
  $('#stack').innerHTML = stack.map(stackRow).join('');
  countStack();
  stack.filter((s) => s.state === 'offline').forEach(lookUp);
}

const onScan = (code) => (stacking ? scanToStack(code) : scanOne(code));

// --- a whole stack: every scanned book is added straight away
let stack = [], stackNo = 0;
const UNFINISHED = new Set(['looking', 'offline', 'unknown']);
const STACK_SAYS = {
  looking: ['arrows-clockwise', 'Looking it up…'],
  added: ['check-circle', 'Added'],
  arrived: ['check-circle', 'Moved from your wishlist'],
  have: ['info', 'You already have it'],
  unknown: ['warning', 'Not in the online catalogue'],
  offline: ['warning', 'The catalogue can’t be reached'],
};
function stackRow(s) {
  const b = books.find((x) => x.id === s.id), [ic, says] = STACK_SAYS[s.state];
  const line = `<span class="says ${s.state}">${icon(ic, 'sm', s.state === 'looking' ? 'spin' : '')}${says}</span>`;
  const act = (name, label, cls = '') => `<button class="btn ${cls}" data-act="${name}" data-key="${s.key}">${label}</button>`;
  return `<li data-key="${s.key}">${b ? cover(b, 'w-row') : `<span class="cover blank none w-row" aria-hidden="true">${icon('barcode', 'lg')}</span>`}
    <span class="grow"><strong class="title">${esc(b ? b.title : s.isbn)}</strong>${b?.author ? `<span class="small muted clip">${esc(b.author)}</span>` : ''}${line}</span>
    ${s.state === 'added' || s.state === 'arrived' ? act('stack-undo', 'Undo') : s.state === 'unknown' ? act('stack-type', 'Type it in') : s.state === 'offline' ? act('stack-retry', 'Try again') : ''}
    ${s.state === 'unknown' || s.state === 'offline' ? `<button class="btn btn-icon btn-ghost" data-act="stack-drop" data-key="${s.key}" aria-label="Forget ${s.isbn}">${icon('x')}</button>` : ''}</li>`;
}
function countStack() {
  const el = $('#stack-count');
  if (!el) return;
  const n = stack.filter((s) => s.state === 'added' || s.state === 'arrived').length;
  el.innerHTML = n || stack.length ? `<h3>${n ? `${plural(n, 'book')} added` : 'No books added yet'}</h3>` : '<p class="muted">Hold each barcode in the frame. Every book is added for you.</p>';
}
function paintStack(s) {
  const li = $(`#stack [data-key="${s.key}"]`);
  if (li) li.outerHTML = stackRow(s); else $('#stack')?.insertAdjacentHTML('afterbegin', stackRow(s));
  countStack();
}
function say(kind, words) {
  const el = $('#said');
  if (!el) return;
  el.className = `said ${kind}`;
  el.innerHTML = `${icon({ good: 'check-circle', note: 'info', wait: 'arrows-clockwise' }[kind], 'md', kind === 'wait' ? 'spin' : '')}<span class="clip">${esc(words)}</span>`;
  el.hidden = false;
}
// Books without details are kept, so a scan is never lost when the signal is.
const keepWaiting = () => saveSettings({ waiting: stack.filter((s) => UNFINISHED.has(s.state)).map((s) => ({ isbn: s.isbn, state: s.state === 'unknown' ? 'unknown' : 'offline' })).reverse() }).catch(() => {});

function scanToStack(code) {
  const isbn = toIsbn13(code);
  if (!isbn) { say('note', 'Not a book number. Try the other barcode.'); return; }
  const again = stack.find((s) => s.isbn === isbn);
  if (again) {
    if (again.state === 'offline') lookUp(again); else say('note', 'Already in this stack');
    return;
  }
  const s = { key: ++stackNo, isbn, state: 'looking', id: '' };
  stack.unshift(s);
  lookUp(s);
}
async function lookUp(s) {
  s.state = 'looking';
  paintStack(s);
  say('wait', 'Got it. Looking it up…');
  keepWaiting();
  let state;
  try {
    const hit = books.find((b) => b.isbn === s.isbn) || await findByIsbn(s.isbn);
    if (!stack.includes(s)) return;
    state = hit ? await settle(s, hit) : 'unknown';
  } catch { state = 'offline'; }
  s.state = state;
  paintStack(s);
  const title = books.find((b) => b.id === s.id)?.title;
  if (state === 'added' || state === 'arrived') say('good', `Added ${title}`);
  else if (state === 'have') say('note', `You already have ${title}`);
  else say('note', state === 'unknown' ? 'Not in the catalogue. Keep going, it’s saved below.' : 'No connection. Keep going, it’s saved below.');
  keepWaiting();
  if (!sheet.open) render();
}
async function settle(s, hit) {
  const dup = findDuplicate(books, hit), as = ADD_AS[settings.addAs];
  if (!dup) { s.id = (await addBook(hit)).id; return 'added'; }
  s.id = dup.id;
  if (dup.owned || !as.owned) return 'have';
  // A wishlist book in her hands has come home.
  const status = dup.status === 'want' ? as.status : dup.status;
  await saveBook({ ...dup, owned: true, status, isbn: dup.isbn || hit.isbn, startedOn: dup.startedOn || (status === 'reading' ? today() : '') });
  s.was = dup;
  fetchCover(dup.id, hit.coverUrl).catch(() => {});
  return 'arrived';
}

// --- one at a time
async function scanOne(code) {
  const isbn = toIsbn13(code);
  const box = $('#scan');
  if (!box) return;
  if (!isbn) { box.innerHTML = '<p>That barcode isn’t a book number. Look for one starting with 978 or 979.</p>'; return; }
  const mine = ++scanNo;
  const have = books.find((b) => b.isbn === isbn);
  if (have) { box.innerHTML = resultRow(have, have); return; }
  box.innerHTML = `<p class="row">${icon('arrows-clockwise', 'md', 'spin')}Looking up ${isbn}…</p>`;
  try {
    const hit = await findByIsbn(isbn);
    if (mine !== scanNo || !$('#scan')) return;
    if (hit) { $('#scan').innerHTML = resultRow(hit, findDuplicate(books, hit)); return; }
    $('#scan').innerHTML = missHtml('This book isn’t in the online catalogue.', isbn);
  } catch {
    if (mine === scanNo && $('#scan')) $('#scan').innerHTML = missHtml('The catalogue can’t be reached. Check your signal and scan again.', isbn);
  }
}
const missHtml = (msg, isbn = '') => `<div class="stack"><p>${msg}</p><button class="btn" data-act="manual" data-isbn="${isbn}">Add it by hand</button></div>`;

function resultRow(r, dup) {
  const key = ++offerKey;
  if (!dup) offers.set(key, r);
  return `<div class="now">${r.coverUrl ? `<img class="cover w-row" src="${esc(r.coverUrl)}" alt="">` : cover({ cover: '', color: '', ...r }, 'w-row')}
  <span class="grow"><strong>${esc(r.title)}</strong><br><span class="small muted">${esc([r.author, r.year].filter(Boolean).join(', '))}</span></span>
  ${dup ? `<button class="btn" data-act="open" data-id="${dup.id}">${icon('check')}${dup.owned ? 'You have it' : 'On wishlist'}</button>` : `<button class="btn btn-primary" data-act="add-found" data-i="${key}" aria-label="Add ${esc(r.title)}">Add</button>`}</div>`;
}

async function runSearch(q) {
  const box = $('#results');
  lastQuery = q;
  if (!q.trim()) return;
  if (toIsbn13(q)) { scanOne(q); box.innerHTML = ''; $('#scan').scrollIntoView({ block: 'center' }); return; }
  const mine = ++searchNo;
  box.innerHTML = `<p class="row">${icon('arrows-clockwise', 'md', 'spin')}Searching…</p>`;
  try {
    const hits = await searchBooks(q);
    if (mine !== searchNo || !$('#results')) return;
    box.innerHTML = hits.length ? `<ul class="results">${hits.map((h) => `<li>${resultRow(h, findDuplicate(books, h)).replace('class="now"', 'class="now grow"')}</li>`).join('')}</ul>` : missHtml('No books matched. Try fewer words, or just the title.');
  } catch {
    if (mine === searchNo && $('#results')) box.innerHTML = missHtml('The catalogue can’t be reached. Check your signal and search again.');
  }
}

async function addFound(i, btn) {
  const hit = offers.get(i);
  if (!hit) return;
  btn.disabled = true;
  const book = await addBook(hit).catch(() => null);
  if (!book) { btn.disabled = false; return; }
  btn.outerHTML = `<button class="btn" data-act="open" data-id="${book.id}">${icon('check')}Added</button>`;
}
async function addBook(hit) {
  const book = newBook(hit, settings.addAs);
  await saveBook(book);
  // The picture and the series can take a moment, so they follow after the book is safely stored.
  fetchCover(book.id, hit.coverUrl).catch(() => {});
  tendSeries();
  return book;
}
async function fetchCover(id, url) {
  const art = await coverFromUrl(url);
  const saved = books.find((b) => b.id === id);
  if (!art || !saved || saved.cover) return;
  await saveBook({ ...saved, ...art });
  if (current?.id === id && !current.cover) { Object.assign(current, art); if (sheet.open) $('.hero .cover', sheet)?.replaceWith(document.createRange().createContextualFragment(cover(current, 'w-lg'))); }
  const s = stack.find((x) => x.id === id);
  if (s && $(`#stack [data-key="${s.key}"]`)) paintStack(s);
  if (!sheet.open) render();
}

// --- pick my next read
let deck = [], picked = null;
function pickNext() {
  const ready = nextReads(books);
  // Every waiting book gets its turn before any comes round again.
  deck = deck.filter((id) => ready.some((b) => b.id === id));
  if (!deck.length) {
    deck = ready.map((b) => b.id);
    for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
    if (deck.length > 1 && deck.at(-1) === picked) deck.unshift(deck.pop());
  }
  picked = deck.pop();
  visit({ to: 'next' });
}
function showNext() {
  flush();
  current = null;
  const ready = nextReads(books), b = ready.find((x) => x.id === picked);
  if (!b && ready.length) { pickNext(); return; }
  if (!b) {
    const lent = books.some((b) => b.owned && b.status === 'want');
    openSheet('My next read', `<div class="empty">${keepsake('teapot')}<h2>Nothing is waiting to be read</h2><p class="muted">${lent ? 'Your unread books are all lent out.' : 'Books you own and mark “To read” will be picked from here.'}</p><button class="btn btn-primary" data-act="add">${icon('plus')}Add a book</button></div>`);
    return;
  }
  openSheet('My next read', `<div class="pickone"><button class="open" data-act="open" data-id="${b.id}" aria-label="Open ${esc(b.title)}">${cover(b)}</button>
      <div><h2>${esc(b.title)}</h2><p>${esc(b.author)}</p><p class="small muted">${esc([b.series && b.series.name + placeIn(b.series), b.pages && plural(b.pages, 'page')].filter(Boolean).join(' · '))}</p></div></div>
    <div class="stack"><button class="btn btn-primary wide" data-act="start-reading" data-id="${b.id}">${icon('book-open')}Start reading</button>
      ${ready.length > 1 ? `<button class="btn wide" data-act="next">${icon('shuffle')}Pick another</button>` : '<p class="small muted centre">This is the only one waiting right now.</p>'}</div>`);
}

// --- favorite quotes
const quoteText = (q) => `<span class="words">“${esc(q.text)}”</span>`;
const allQuotes = () => books.flatMap((b) => (b.quotes || []).map((q) => ({ ...q, book: b })));
// One quote greets her each time the app opens.
let greetingId = null;
function greeting() {
  const all = allQuotes();
  if (!all.length) return '';
  const q = all.find((x) => x.id === greetingId) || all[Math.floor(Math.random() * all.length)];
  greetingId = q.id;
  return `<button class="quote greet" data-act="quotes">${quoteText(q)}<span class="small muted clip">${esc(q.book.title)}</span></button>`;
}
function showQuotes() {
  flush();
  current = null;
  openSheet('Favorite quotes', allQuotes().map((q) => `<button class="quote" data-act="open" data-id="${q.book.id}">${quoteText(q)}<span class="small muted">${esc(q.book.title)}${q.page ? `, page ${q.page}` : ''}</span></button>`).join(''), { back: backTo() });
}
function showQuote(q) {
  openSheet(q ? 'Edit quote' : 'Add a quote', `<form class="stack" data-form="quote" data-id="${q?.id || ''}"><label class="field-group"><span class="field-label">The words you love</span><textarea class="textarea" name="text" rows="6" required maxlength="2000">${esc(q?.text || '')}</textarea>
      <span class="field-help">To skip the typing, touch and hold in the box and look for Scan Text.</span></label>
    <label class="field-group"><span class="field-label">Page</span><input class="input" name="page" type="number" inputmode="numeric" min="0" max="20000" value="${q?.page || ''}"></label>
    <button class="btn btn-primary wide">Save quote</button>${q ? `<button type="button" class="btn btn-danger wide" data-act="drop-quote" data-id="${q.id}">${icon('trash')}Remove quote</button>` : ''}</form>`, { back: 'back', done: 'Cancel' });
}

// --- her own shelves
function showShelf(draft) {
  flush();
  const list = [...books].sort(SORTS.title.cmp);
  openSheet(draft.old ? 'Edit shelf' : 'New shelf', `<form class="stack" data-form="shelf"><label class="field-group"><span class="field-label">Name</span><input class="input" name="name" required maxlength="40" value="${esc(draft.name)}" placeholder="Comfort rereads" autocapitalize="sentences"></label>
      <p class="field-error" id="form-error" role="alert" hidden></p><button class="btn btn-primary wide">Save shelf</button>${draft.old ? `<button type="button" class="btn btn-danger wide" data-act="drop-shelf">${icon('trash')}Remove shelf</button>` : ''}</form>
    <section class="stack"><h3>Books on this shelf <span class="count" id="picked">${draft.picked.size}</span></h3><ul class="results">${list.map((b) => `<li><button class="open pickrow" data-act="pick-book" data-id="${b.id}" aria-pressed="${draft.picked.has(b.id)}">${icon('check')}<span class="grow"><strong class="title">${esc(b.title)}</strong><span class="small muted clip">${esc(b.author)}</span></span></button></li>`).join('')}</ul></section>`, { back: backTo(), done: 'Cancel' });
}
async function saveShelf(draft, name) {
  const changed = [];
  books = books.map((b) => {
    const had = b.shelves || [], rest = had.filter((n) => n !== draft.old && n !== name);
    const next = name && draft.picked.has(b.id) ? [...rest, name] : rest;
    if (next.length === had.length && next.every((n) => had.includes(n))) return b;
    changed.push({ ...b, shelves: next, updated: Date.now() });
    return changed.at(-1);
  });
  await guard(db.putBooks(changed));
  const names = shelfNames(books, settings.shelves).filter((n) => n !== name);
  const at = names.indexOf(draft.old);
  if (at >= 0) names.splice(at, 1, ...(name ? [name] : [])); else if (name) names.push(name);
  await saveSettings({ shelves: names });
}

// --- the reading timer: the moon grows from new to full. Only times are stored, so locking the phone doesn't stop it.
const spent = (s) => s.banked + (s.since ? Date.now() - s.since : 0);
const clock = (ms) => { const t = Math.floor(ms / 1000), h = Math.floor(t / 3600), p = (n) => String(n).padStart(2, '0'); return h ? `${h}:${p(Math.floor(t / 60) % 60)}:${p(t % 60)}` : `${Math.floor(t / 60)}:${p(t % 60)}`; };
const moonAt = (s) => Math.min(0.5, 0.04 + (spent(s) / (s.goal * 6e4)) * 0.46);
function sessionPanel() {
  const s = settings.session, b = s && books.find((x) => x.id === s.id);
  if (!b) return '';
  return `<section class="panel now" aria-label="Reading timer"><button class="open" data-act="session" data-id="${b.id}"><span class="art-moon small-moon" data-moon>${moon(moonAt(s))}</span><span class="grow"><strong class="clip">${esc(b.title)}</strong><span class="small muted">${s.since ? 'Reading for' : 'Paused at'} <span data-clock>${clock(spent(s))}</span></span></span></button><button class="btn" data-act="session" data-id="${b.id}">Open</button></section>`;
}
let length = 30, ticks = 0;
function showSession(id) {
  flush();
  current = null;
  const s = settings.session, b = books.find((x) => x.id === (s?.id || id));
  const top = `<div class="gift session"><div class="glow" data-moon>${moon(s ? moonAt(s) : 0.04)}</div>`;
  openSheet('Reading time', s ? `${top}<p class="clock" data-clock>${clock(spent(s))}</p><h2>${esc(b.title)}</h2><p class="muted" id="full">${fullness(s)}</p></div>
    <div class="stack"><button class="btn wide" data-act="session-pause">${icon(s.since ? 'pause' : 'play')}${s.since ? 'Pause' : 'Keep reading'}</button><button class="btn btn-primary wide" data-act="session-done">${icon('check')}Finish</button></div>`
    : `${top}<h2>${esc(b.title)}</h2><p class="muted">Settle in. The moon will be full when your time is up.</p></div>
    <div class="stack"><div class="btn-group fill" role="group" aria-label="How long">${[15, 30, 45, 60].map((m) => `<button class="btn" data-act="session-length" data-m="${m}" aria-pressed="${length === m}">${m} min</button>`).join('')}</div>
      <button class="btn btn-primary wide" data-act="session-start" data-id="${b.id}">${icon('book-open')}Start reading</button></div>`, { back: backTo() });
  if (s?.since) stayAwake();
}
const fullness = (s) => (spent(s) >= s.goal * 6e4 ? 'Your moon is full. Stay as long as you like.' : s.since ? `Full in about ${Math.ceil(s.goal - spent(s) / 6e4)} min` : 'Paused');
setInterval(() => {
  const s = settings.session;
  if (!s?.since || document.hidden) return;
  document.querySelectorAll('[data-clock]').forEach((el) => { el.textContent = clock(spent(s)); });
  if (ticks++ % 5) return;
  document.querySelectorAll('[data-moon]').forEach((el) => { el.innerHTML = moon(moonAt(s)); });
  if ($('#full')) $('#full').textContent = fullness(s);
}, 1000);
// Keeps the screen on while the timer is showing, where the phone allows it.
let awake = null;
async function stayAwake() {
  if (awake && !awake.released) return;
  awake = await navigator.wakeLock?.request('screen').catch(() => null) || null;
}
const letSleep = () => { awake?.release().catch(() => {}); awake = null; };
function finishSession() {
  const s = settings.session, b = books.find((x) => x.id === s.id);
  letSleep();
  openSheet('Reading time', `<form class="stack" data-form="session"><div class="gift"><div class="glow">${moon(moonAt(s))}</div><h2>${esc(b.title)}</h2></div>
    <div class="two"><label class="field-group"><span class="field-label">Minutes read</span><input class="input" name="min" type="number" inputmode="numeric" min="0" max="1440" value="${Math.round(spent(s) / 6e4)}"></label>
      <label class="field-group"><span class="field-label">I’m on page</span><input class="input" name="page" type="number" inputmode="numeric" min="0" max="20000" value="${b.page || ''}"></label></div>
    <button class="btn btn-primary wide">Save reading time</button><button type="button" class="btn btn-danger wide" data-act="session-drop">Discard this time</button></form>`, { back: 'session-back', done: 'Close' });
}

// --- the year in books
async function showRecap() {
  const year = ui.year, recap = yearRecap(books, year), name = settings.name.trim();
  openSheet(`My ${year} in books`, `<div id="card"><p class="row muted" role="status">${icon('arrows-clockwise', 'md', 'spin')}Drawing your year…</p></div>`);
  let url;
  onSheetClose = () => URL.revokeObjectURL(url);
  try {
    const blob = await drawRecap(recap, { year, title: name ? `${name}${/s$/i.test(name) ? '’' : '’s'}` : 'My' });
    const box = $('#card');
    if (!box) return;
    url = URL.createObjectURL(blob);
    recapFile = new File([blob], `moonshelf-${year}.png`, { type: 'image/png' });
    box.className = 'stack';
    box.innerHTML = `<img class="recap" src="${url}" alt="${esc(`${year} in books: ${plural(recap.count, 'book')} finished, ${plural(recap.pages, 'page')} read.`)}"><button class="btn btn-primary wide" data-act="share-recap">${icon('export')}Share or save picture</button>`;
  } catch (e) {
    console.error(e);
    if ($('#card')) $('#card').innerHTML = '<p>The picture couldn’t be drawn. Close this and try again.</p>';
  }
}
let recapFile = null;
// Hands a file to the phone's share sheet, or downloads it where there isn't one. False when she backs out.
async function handOut(file) {
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; } catch (e) {
      if (e.name !== 'AbortError') throw e;
      return false;
    }
  }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  return true;
}

// --- rewards
const wholeSeries = () => seriesGroups(books).filter((g) => volumes.get(g.key)?.list.length > 1 && rowsOf(g).every(isOwned)).length;
const now = () => libraryNow(books, settings, wholeSeries());
const monthName = (id, style = 'long') => new Date(+id.slice(0, 4), +id.slice(5) - 1, 1).toLocaleDateString(undefined, { month: style });
const isMoon = (id) => id.includes('-');
const reward = (id) => (isMoon(id) ? { name: `${monthName(id)} moon`, did: `finished “${MONTHLY[+id.slice(5) - 1].name}”`, art: moon(moonFor(id)) } : { ...CHALLENGES.find((c) => c.id === id), art: keepsake(id) });
// Twelve moons, growing to full in the middle of the year and back again.
const moonFor = (id) => 0.12 + (+id.slice(5) - 1) * 0.069;

function monthCard() {
  const m = monthly(now()), done = Boolean(settings.earned[m.id]);
  return `<section class="panel month" aria-label="${esc(monthName(m.id))} challenge"><div class="art-moon${done ? '' : ' asleep'}">${moon(moonFor(m.id))}</div><div class="grow"><p class="small muted">${esc(monthName(m.id))} challenge</p><h2>${esc(m.name)}</h2><p>${esc(m.task)}</p>
    ${done ? `<span class="says good">${icon('check-circle', 'sm')}The moon is yours</span>` : m.goal > 1 ? `<div class="progress-meta"><span>${m.have} of ${m.goal}</span></div>${bar(Math.round((m.have / m.goal) * 100), 'Challenge progress')}` : ''}</div></section>`;
}
function rewardsHtml() {
  const l = now(), got = CHALLENGES.filter((c) => settings.earned[c.id]), year = l.day.slice(0, 4);
  const moons = [...Array(12).keys()].map((m) => `${year}-${String(m + 1).padStart(2, '0')}`);
  // The ones she is closest to come first among those still to earn.
  const todo = CHALLENGES.filter((c) => !settings.earned[c.id]).map((c) => ({ c, have: progressOf(c, l) })).sort((a, b) => b.have / b.c.goal - a.have / a.c.goal);
  return `<header><h1>Rewards</h1></header>${monthCard()}
    <section class="stack"><h2>Keepsakes <span class="count">${got.length} of ${CHALLENGES.length}</span></h2>
      ${got.length ? `<ul class="tiles">${got.map((c) => `<li><button class="tile" data-act="keepsake" data-id="${c.id}"><span class="stand">${keepsake(c.id)}</span><strong>${esc(c.name)}</strong>${settings.away.includes(c.id) ? '<span class="small muted">Put away</span>' : ''}</button></li>`).join('')}</ul>` : '<p class="muted">Each one you earn finds a place on your bookshelf.</p>'}</section>
    ${todo.length ? `<section class="stack"><h2>Still to earn</h2><ul class="results">${todo.map(({ c, have }) => `<li><span class="stand mini">${keepsake(c.id)}</span><span class="grow"><strong class="title">${esc(c.name)}</strong><span class="says">${esc(c.task)}</span>${c.goal > 1 ? bar(Math.round((have / c.goal) * 100), `Progress to ${c.name}`) : ''}</span>${c.goal > 1 ? `<span class="count">${have} of ${c.goal}</span>` : c.needsGoal && !settings.goal ? '<button class="btn" data-act="tab" data-tab="year">Set a goal</button>' : ''}</li>`).join('')}</ul></section>` : ''}
    <section class="stack"><h2>Moons of ${year} <span class="count">${moons.filter((m) => settings.earned[m]).length} of 12</span></h2><ol class="moons">${moons.map((m) => `<li><span class="art-moon${settings.earned[m] ? '' : ' asleep'}">${moon(moonFor(m))}</span><span>${esc(monthName(m, 'short'))}</span><span class="sr-only">${settings.earned[m] ? 'earned' : 'not earned'}</span></li>`).join('')}</ol></section>`;
}
function showKeepsake(id) {
  const c = reward(id), out = !settings.away.includes(id);
  openSheet('Keepsake', `<div class="gift"><div class="glow">${c.art}</div><h2>${esc(c.name)}</h2><p class="muted">You ${esc(c.did)}.</p><p class="small muted">${esc(new Date(`${settings.earned[id]}T12:00`).toLocaleDateString(undefined, { dateStyle: 'long' }))}</p></div>
    <div class="panel"><label class="switch-row"><span>Keep it on my bookshelf</span><button class="switch" role="switch" data-act="put-out" data-id="${id}" aria-checked="${out}" aria-label="Keep it on my bookshelf"></button></label></div>`);
}
// Rewards are handed over when nothing else is open, so they never interrupt.
function handOver() {
  if (sheet.open || !settings.started || document.hidden) return;
  const { earned, fresh } = newlyEarned(now());
  if (!fresh.length) return;
  saveSettings({ earned }).catch(() => {});
  render();
  const gifts = fresh.map(reward);
  openSheet(gifts.length > 1 ? 'Look what you’ve earned' : isMoon(fresh[0]) ? 'You earned a moon' : 'You earned a keepsake', gifts.length === 1
    ? `<div class="gift"><div class="glow">${gifts[0].art}</div><h2>${esc(gifts[0].name)}</h2><p>You ${esc(gifts[0].did)}.</p></div><button class="btn btn-primary wide" data-act="close">${isMoon(fresh[0]) ? 'Hang it up' : 'Put it on my bookshelf'}</button>`
    : `<p class="centre">All of this is for the reading you’ve done.</p><ul class="tiles">${gifts.map((r) => `<li><div class="tile"><span class="stand">${r.art}</span><strong>${esc(r.name)}</strong></div></li>`).join('')}</ul><button class="btn btn-primary wide" data-act="close">Keep them all</button>`, { done: 'Close' });
}

// --- series
const volumes = new Map(); // series key -> { at, list }, also kept on the phone
const pause = (ms) => new Promise((done) => { setTimeout(done, ms); });
const groupOf = (id) => seriesGroups(books).find((g) => g.id === id);
const rowsOf = (g) => seriesRows(g, volumes.get(g.key)?.list || [], books);
const isOwned = (r) => Boolean(r.book?.owned);

async function loadVolumes(key) {
  const list = await seriesBooks(key);
  const entry = { at: Date.now(), list };
  volumes.set(key, entry);
  await db.setSetting(`series:${key}`, entry);
}
function showSeries(id, trouble = false) {
  const g = groupOf(id);
  if (!g) { sheet.close(); return; }
  flush();
  current = null;
  const rows = rowsOf(g), have = rows.filter(isOwned).length, known = volumes.has(g.key), listed = known && volumes.get(g.key).list.length > 0;
  openSheet('Series', `<div class="stack"><h2>${esc(g.name)}</h2>
      ${listed ? `<div><div class="progress-meta"><span>${have === rows.length ? 'You have them all' : `You have ${have} of ${rows.length}`}</span><span>${rows.filter((r) => r.book?.status === 'finished').length} finished</span></div>${bar(Math.round((have / rows.length) * 100), 'Books you have')}</div>`
    : g.key && !known && !trouble ? `<p class="row muted" role="status">${icon('arrows-clockwise', 'md', 'spin')}Finding the other books…</p>`
      : g.key && !known ? '<div class="row"><p class="grow muted">The full list can’t be reached.</p><button class="btn" data-act="series-retry">Try again</button></div>'
        : '<p class="muted">Only the books you’ve added are listed here.</p>'}</div>
    <ol class="results">${rows.map((r, i) => seriesRow(r, i)).join('')}</ol>`, { back: backTo() });
  if (g.key && !known && !trouble) {
    loadVolumes(g.key).then(() => { if (isOpen('series', id)) showSeries(id); }, () => { if (isOpen('series', id)) showSeries(id, true); });
  }
}
function seriesRow(r, i) {
  const b = r.book;
  const [kind, ic, says] = !b ? ['missing', 'circle-dashed', 'Missing'] : b.lentTo ? ['good', 'hand-heart', `Lent to ${b.lentTo}`]
    : b.owned ? ['good', 'check-circle', b.status === 'want' ? 'You have it' : `You have it · ${STATUSES[b.status]}`]
      : b.status === 'want' ? ['wish', 'heart', 'On your wishlist'] : ['', STATUS_ICON[b.status], `${STATUSES[b.status]} · Not on your shelf`];
  const inside = `<span class="place">${esc(r.position)}</span>${b ? cover(b, 'w-row') : `<span class="cover blank none w-row" aria-hidden="true">${icon('book-open', 'lg')}</span>`}
    <span class="grow"><strong class="title">${esc(r.title)}</strong><span class="says ${kind}">${icon(ic, 'sm')}<span class="clip">${esc(says)}</span></span></span>`;
  return b ? `<li><button class="open" data-act="open" data-id="${b.id}">${inside}${icon('caret-right', 'sm')}</button></li>`
    : `<li>${inside}${r.found ? `<button class="btn" data-act="wish" data-i="${i}" aria-label="Wish for ${esc(r.title)}">${icon('heart')}Wish</button>` : ''}</li>`;
}
function seriesPage() {
  const groups = seriesGroups(books);
  return `<header><h1>My series</h1></header>${groups.length ? seriesListHtml(groups) : `<div class="panel empty">${keepsake('bookends')}<h2>No series yet</h2><p class="muted">When you add a book that belongs to a series, it shows up here with the ones you have and the ones you’re missing.</p></div>`}`;
}
function seriesListHtml(groups) {
  return `<ul class="results">${groups.map((g) => {
    const rows = rowsOf(g), have = rows.filter(isOwned).length, listed = volumes.get(g.key)?.list.length > 0, whole = listed && have === rows.length;
    return `<li><button class="open" data-act="series" data-id="${esc(g.id)}">${cover(g.books.find((b) => b.cover) || g.books[0], 'w-row')}
      <span class="grow"><strong class="title">${esc(g.name)}</strong><span class="says ${whole ? 'good' : ''}">${whole ? `${icon('check-circle', 'sm')}You have all ${rows.length}` : listed ? `You have ${have} of ${rows.length}` : `${plural(have, 'book')} on your shelf`}</span>${listed ? bar(Math.round((have / rows.length) * 100), `Books you have in ${g.name}`) : ''}</span>${icon('caret-right', 'sm')}</button></li>`;
  }).join('')}</ul>`;
}

// Looks up series for books that haven't been checked, one at a time so the catalogue isn't rushed.
// Anything that fails is simply tried again the next time the app opens or a book is added.
let tending = false, tendAgain = false;
async function tendSeries() {
  if (tending) { tendAgain = true; return; }
  tending = true;
  const month = 30 * 864e5;
  let trouble = 0;
  const tried = new Set();
  while (trouble < 3 && navigator.onLine !== false) {
    tendAgain = false;
    const book = books.find((b) => b.series === undefined && !tried.has(b.id));
    const key = !book && seriesGroups(books).map((g) => g.key).find((k) => k && !tried.has(k) && !(Date.now() - volumes.get(k)?.at < month));
    if (!book && !key) { if (tendAgain) continue; break; }
    tried.add(book?.id || key);
    try {
      if (key) await loadVolumes(key);
      else await tagSeries(book.id, cleanSeries(await findSeries(book)));
      trouble = 0;
      if (!sheet.open && ui.tab === 'series') render();
    } catch { trouble += 1; }
    await pause(1100);
  }
  tending = false;
  handOver();
  if (tendAgain && trouble < 3) tendSeries();
}
async function tagSeries(id, series) {
  const i = books.findIndex((b) => b.id === id);
  if (i < 0 || books[i].series !== undefined) return;
  // Not an edit of hers, so the book's "updated" time stays as it was.
  books[i] = { ...books[i], series };
  await db.putBook(books[i]);
  if (current?.id !== id) return;
  current.series = series;
  const line = $('#series-line');
  if (line) { line.innerHTML = seriesLine(current); line.hidden = !series; }
}

// --- settings
function openSettings() {
  const themes = { auto: 'Match my phone', light: 'Light', dark: 'Dark', hc: 'High contrast' };
  openSheet('Settings', `<label class="field-group"><span class="field-label">Whose Moonshelf is this?</span><input class="input" data-set="name" maxlength="40" value="${esc(settings.name)}" autocapitalize="words"></label>
    <label class="field-group"><span class="field-label">Appearance</span><span class="adorn"><select class="select" data-set="theme">${Object.entries(themes).map(([k, l]) => `<option value="${k}" ${settings.theme === k ? 'selected' : ''}>${l}</option>`).join('')}</select>${icon('caret-down', 'sm', 'r')}</span></label>
    <label class="field-group"><span class="field-label">Seasonal touches</span><span class="adorn"><select class="select" data-set="seasons">${Object.entries({ north: 'Follow the seasons', south: 'Follow the southern seasons', off: 'Off' }).map(([k, l]) => `<option value="${k}" ${settings.seasons === k ? 'selected' : ''}>${l}</option>`).join('')}</select>${icon('caret-down', 'sm', 'r')}</span></label>
    <div class="panel stack"><h3>Backup</h3><p class="small muted">Your ${plural(books.length, 'book')} ${books.length === 1 ? 'lives' : 'live'} only on this phone. Save a backup to iCloud Drive now and then. ${settings.lastBackup ? `Last backup: ${esc(new Date(`${settings.lastBackup}T12:00`).toLocaleDateString(undefined, { dateStyle: 'medium' }))}.` : 'No backup yet.'}</p>
      <button class="btn btn-primary wide" data-act="backup">${icon('download-simple')}Save a backup</button>
      <button class="btn wide" data-act="restore">${icon('upload-simple')}Restore from a backup</button></div>
    <div class="panel stack small muted"><h3>About</h3><p>Moonshelf ${APP_VERSION}, built on Gridiron 1.0.1.</p><p>Book details and covers come from Open Library. It is sent the titles and book numbers it needs to look up; your notes, quotes, ratings and reading history never leave this phone.</p>
      <p>Typeface: IBM Plex, SIL Open Font License 1.1. Icons: Phosphor, MIT License. Barcode reader: zxing-wasm, MIT License, and zxing-cpp, Apache License 2.0.</p></div>`);
}

async function backup() {
  flush();
  const file = new File([JSON.stringify(makeBackup(books, { name: settings.name, goal: settings.goal, earned: settings.earned, away: settings.away, shelves: settings.shelves }))], `moonshelf-${today()}.json`, { type: 'application/json' });
  try { if (!await handOut(file)) return; } catch {
    notify('danger', 'The backup was not saved', 'Try again from Settings.');
    return;
  }
  await saveSettings({ lastBackup: today() });
  notify('success', 'Backup made', plural(books.length, 'book'));
  if (!sheet.open) render();
}

function restore() {
  const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.json,application/json' });
  input.onchange = async () => {
    let changed, data;
    try {
      data = JSON.parse(await input.files[0].text());
      changed = mergeBackup(books, data);
    } catch (e) {
      notify('danger', 'That file can’t be restored', e.message === 'newer-backup' ? 'It was made by a newer version of this app. Close and reopen the app to update it.' : 'Choose a file whose name starts with “moonshelf”.');
      return;
    }
    await guard(db.putBooks(changed));
    books = await db.allBooks();
    await saveSettings({ started: true, name: settings.name || String(data.settings?.name ?? '').slice(0, 40), goal: settings.goal || Math.min(999, Math.max(0, Math.round(Number(data.settings?.goal) || 0))), earned: { ...cleanEarned(data.settings?.earned), ...settings.earned }, away: [...new Set([...settings.away, ...(Array.isArray(data.settings?.away) ? data.settings.away : [])])].filter((id) => KEEPSAKES[id]), shelves: [...new Set([...settings.shelves, ...(Array.isArray(data.settings?.shelves) ? data.settings.shelves : []).map(shelfName).filter(Boolean)])] });
    if (sheet.open) sheet.close(); else render();
    tendSeries();
    notify('success', 'Backup restored', changed.length ? `${plural(changed.length, 'book')} added or updated.` : 'Everything in it was already here.');
  };
  input.click();
}

// ---------------------------------------------------------------- events
const dropFromStack = (s) => { stack = stack.filter((x) => x !== s); $(`#stack [data-key="${s.key}"]`)?.remove(); countStack(); };
const redrawSeries = (id) => { const y = $('.body', sheet).scrollTop; showSeries(id); $('.body', sheet).scrollTop = y; };
function openManual(isbn = '', s = null) {
  manualFor = s;
  draftCover = null;
  openSheet('Add by hand', editHtml({ isbn }, true), { back: 'back-to-add', done: 'Cancel' });
}
const actions = {
  tab: (d) => { ui.tab = d.tab; render(); scrollTo(0, 0); },
  add: () => openAdd(),
  'find-new': () => openAdd({ query: ui.query }),
  'finish-stack': () => openAdd({ stacked: true }),
  mode: (d) => setMode(Boolean(d.k)),
  'stack-undo': async (d) => {
    const s = stack.find((x) => x.key === +d.key);
    if (s.was) await saveBook(s.was); else await dropBook(s.id);
    dropFromStack(s);
    say('note', 'Taken back out');
  },
  'stack-retry': (d) => lookUp(stack.find((x) => x.key === +d.key)),
  'stack-drop': (d) => { dropFromStack(stack.find((x) => x.key === +d.key)); keepWaiting(); },
  'stack-type': (d) => { const s = stack.find((x) => x.key === +d.key); openManual(s.isbn, s); },
  find: () => {
    ui.finding = !ui.finding;
    ui.query = '';
    render();
    if (ui.finding) $('#search').focus();
  },
  found: (d) => { const hit = related.get(current.id)[+d.i]; visit({ to: 'found', id: hit.work, hit }); },
  'related-retry': () => findRelated(current),
  take: async (d) => {
    const { hit } = trail.at(-1);
    const book = newBook(hit, d.k);
    await saveBook(book);
    fetchCover(book.id, hit.coverUrl).catch(() => {});
    showFound(hit);
    notify('success', d.k === 'wish' ? 'On your wishlist' : 'On your shelf', book.title);
  },
  keepsake: (d) => showKeepsake(d.id),
  'put-out': async (d) => {
    const away = settings.away.includes(d.id) ? settings.away.filter((x) => x !== d.id) : [...settings.away, d.id];
    await saveSettings({ away });
    showKeepsake(d.id);
  },
  quotes: () => visit({ to: 'quotes' }),
  quote: (d) => { flush(); visit({ to: 'quote', id: d.id || 'new', book: current.id, q: current.quotes?.find((x) => x.id === d.id) }); },
  'drop-quote': async (d) => { current.quotes = current.quotes.filter((q) => q.id !== d.id); await saveBook(current); actions.back(); },
  shelf: (d) => {
    const picked = new Set(d.name ? books.filter(filterTest(`shelf:${d.name}`)).map((b) => b.id) : d.with ? [d.with] : []);
    visit({ to: 'shelf', draft: { old: d.name || '', name: d.name || '', picked } });
  },
  'pick-book': (d, btn) => {
    const { picked } = trail.at(-1).draft, on = !picked.has(d.id);
    if (on) picked.add(d.id); else picked.delete(d.id);
    btn.setAttribute('aria-pressed', on);
    $('#picked').textContent = picked.size;
  },
  'drop-shelf': async () => { const { draft } = trail.at(-1); await saveShelf(draft, ''); ui.filter = 'all'; sheet.close(); notify('info', 'Shelf removed', 'Its books are still in your library.'); },
  'on-shelf': async (d) => {
    const had = current.shelves || [];
    current.shelves = had.includes(d.name) ? had.filter((n) => n !== d.name) : [...had, d.name];
    refreshBook();
    if (!settings.shelves.includes(d.name)) await saveSettings({ shelves: shelfNames(books, settings.shelves) });
    await saveBook(current);
  },
  session: (d) => visit({ to: 'session', id: d.id }),
  'session-length': (d) => { length = +d.m; sheet.querySelectorAll('[data-act=session-length]').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.m === length)); },
  'session-start': async (d) => {
    const b = books.find((x) => x.id === d.id);
    if (b.status !== 'reading') await saveBook(changeStatus(b, 'reading'));
    await saveSettings({ session: { id: d.id, goal: length, banked: 0, since: Date.now() } });
    showSession(d.id);
  },
  'session-pause': async () => {
    const s = settings.session;
    await saveSettings({ session: { ...s, banked: spent(s), since: s.since ? null : Date.now() } });
    if (s.since) letSleep();
    showSession(s.id);
  },
  'session-done': async () => {
    const s = settings.session;
    await saveSettings({ session: { ...s, banked: spent(s), since: null } });
    finishSession();
  },
  'session-back': () => showSession(settings.session.id),
  'session-drop': async () => { await saveSettings({ session: null }); sheet.close(); },
  recap: showRecap,
  'share-recap': () => handOut(recapFile).catch(() => notify('danger', 'The picture was not shared', 'Try again.')),
  next: pickNext,
  'start-reading': async (d) => {
    const b = changeStatus(books.find((x) => x.id === d.id), 'reading');
    await saveBook(b);
    sheet.close();
    scrollTo(0, 0);
    notify('success', 'Happy reading', b.title);
  },
  series: (d) => visit({ to: 'series', id: d.id }),
  'series-retry': () => showSeries(trail.at(-1).id),
  wish: async (d) => {
    const { id } = trail.at(-1), found = rowsOf(groupOf(id))[+d.i].found;
    const book = newBook(found, 'wish');
    await saveBook(book);
    fetchCover(book.id, found.coverUrl).then(() => { if (isOpen('series', id)) redrawSeries(id); }).catch(() => {});
    redrawSeries(id);
  },
  back: () => { trail.pop(); const step = trail.at(-1); steps[step.to]({ ...step, focus: '' }); },
  open: (d) => openBook(d.id, d.focus),
  close: () => sheet.close(),
  settings: openSettings,
  backup, restore,
  'browse-anyway': () => { ui.browseAnyway = true; render(); },
  filter: (d) => { ui.filter = d.k; ui.query = ''; const x = $('.filters').scrollLeft; if (!ui.query) ui.finding = false; render(); $('.filters').scrollLeft = x; },
  view: async (d) => { await saveSettings({ view: d.k }); render(); },
  year: (d) => { ui.year += +d.d; render(); },
  status: async (d) => { current = changeStatus(current, d.k); refreshBook(); await saveBook(current); },
  rate: async (d) => { current.rating = current.rating === +d.n ? 0 : +d.n; refreshBook(); await saveBook(current); },
  owned: async () => { current.owned = !current.owned; if (!current.owned) current.lentTo = current.lentOn = ''; refreshBook(); await saveBook(current); },
  returned: async () => { current.lentTo = current.lentOn = ''; refreshBook(); await saveBook(current); },
  'add-found': (d, btn) => addFound(+d.i, btn),
  edit: () => { flush(); draftCover = null; openSheet('Edit details', editHtml(current, false), { back: 'back-to-book', done: 'Cancel' }); },
  'back-to-book': () => openBook(current.id),
  manual: (d) => openManual(d.isbn),
  'back-to-add': () => visit({ to: 'add' }),
  delete: async () => {
    const gone = current;
    if (settings.session?.id === gone.id) await saveSettings({ session: null });
    clearTimeout(saveTimer); saveTimer = 0; current = null;
    await dropBook(gone.id);
    sheet.close();
    notify('info', 'Removed from your library', gone.title, { label: 'Undo', run: async () => { await saveBook(gone); render(); } });
  },
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (el && !el.disabled) actions[el.dataset.act]?.(el.dataset, el);
});

document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.id === 'search') { ui.query = t.value; renderShelf(); return; }
  const f = t.dataset.f;
  if (!f || !current) return;
  if (f === 'page' || f === 'pages') {
    const n = Math.max(0, Math.min(20000, Math.round(+t.value) || 0));
    current[f] = f === 'pages' ? n || null : n;
    if ($('#prog')) $('#prog').innerHTML = bar(progress(current), 'Progress');
  } else current[f] = t.value;
  if (f === 'lentTo') current.lentOn = t.value ? current.lentOn || today() : '';
  saveSoon();
});

document.addEventListener('change', async (e) => {
  const t = e.target;
  if (t.dataset.set) {
    const k = t.dataset.set;
    await saveSettings({ [k]: k === 'goal' ? Math.min(999, Math.max(0, Math.round(+t.value) || 0)) : t.value });
    if (k === 'theme' || k === 'seasons') applyTheme();
    if (k === 'sort') renderShelf();
    if (k === 'goal') { render(); handOver(); }
  }
  if (t.dataset.f === 'lentTo' || t.dataset.f === 'pages') { flush(); refreshBook(); }
  if (t.dataset.file && t.files[0]) {
    const file = t.files[0];
    t.value = '';
    if (t.dataset.file === 'barcode') {
      const code = await readPhoto(file).catch(() => null);
      if (code) onScan(code);
      else if (stacking) say('note', 'No barcode found in that photo');
      else $('#scan').innerHTML = '<p>No barcode found in that photo. Fill the frame with the barcode and keep it sharp.</p>';
    } else {
      draftCover = await coverFromBlob(file).catch(() => null);
      if (!draftCover) { notify('danger', 'That picture can’t be used', 'Choose a photo or a screenshot.'); return; }
      $('.hero .cover', sheet)?.remove();
      const img = Object.assign(new Image(), { className: 'cover w-lg', alt: 'New cover', src: draftCover.cover });
      $('.hero', sheet).prepend(img);
    }
  }
});

document.addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target, data = Object.fromEntries(new FormData(form));
  if (form.dataset.form === 'welcome') {
    await saveSettings({ name: data.name.trim(), started: true });
    navigator.storage?.persist?.();
    render();
  }
  if (form.dataset.form === 'quote') {
    const text = data.text.trim();
    if (!text) return;
    const q = { id: form.dataset.id || crypto.randomUUID(), text, page: Math.max(0, Math.round(+data.page) || 0) }, had = current.quotes || [];
    current.quotes = had.some((x) => x.id === q.id) ? had.map((x) => (x.id === q.id ? q : x)) : [...had, q];
    greetingId = q.id;
    await saveBook(current);
    actions.back();
  }
  if (form.dataset.form === 'shelf') {
    const { draft } = trail.at(-1), name = shelfName(data.name);
    if (!name) return;
    if (name !== draft.old && shelfNames(books, settings.shelves).some((n) => n.toLowerCase() === name.toLowerCase() && n !== draft.old)) {
      const p = $('#form-error'); p.innerHTML = `${icon('x-circle', 'sm')}You already have a shelf with that name.`; p.hidden = false;
      return;
    }
    await saveShelf(draft, name);
    if (trail.length > 1) { actions.back(); return; }
    ui.filter = `shelf:${name}`;
    ui.tab = 'library';
    sheet.close();
  }
  if (form.dataset.form === 'session') {
    const s = settings.session, b = books.find((x) => x.id === s.id), min = Math.min(1440, Math.max(0, Math.round(+data.min) || 0));
    const page = Math.min(20000, Math.max(0, Math.round(+data.page) || 0));
    await saveBook({ ...b, page, sessions: min ? [...(b.sessions || []), { on: today(), min }] : b.sessions || [] });
    await saveSettings({ session: null });
    sheet.close();
    notify('success', min ? `${sayMinutes(min)} well spent` : 'Page saved', b.title);
  }
  if (form.dataset.form === 'search') { document.activeElement?.blur(); runSearch(data.q); }
  if (form.dataset.form === 'manual' || form.dataset.form === 'edit') {
    const isNew = form.dataset.form === 'manual';
    const isbn = data.isbn.trim() ? toIsbn13(data.isbn) : '';
    const fail = (msg) => { const p = $('#form-error'); p.innerHTML = `${icon('x-circle', 'sm')}${esc(msg)}`; p.hidden = false; };
    if (!data.title.trim()) return fail('Give the book a title.');
    if (data.position.trim() && !data.series.trim()) return fail('Name the series, or clear the book number.');
    if (data.position.trim() && !span(data.position)) return fail('The book number should be a number, like 2.');
    if (isbn === null) return fail('That ISBN has a wrong digit. Check it against the back cover, or leave it empty.');
    const details = { title: data.title.trim(), author: data.author.trim(), pages: Math.round(+data.pages) || null, year: Math.round(+data.year) || null, isbn };
    const name = data.series.trim(), before = isNew ? undefined : current.series;
    if (name) {
      // Joining a series that is already on the shelf brings its full list along.
      const same = before && seriesId(before.name) === seriesId(name) ? before : seriesGroups(books).find((g) => g.id === seriesId(name));
      details.series = cleanSeries({ key: same?.key, name, position: data.position.trim() });
    } else if (before) details.series = null;
    if (isNew) {
      const dup = findDuplicate(books, details);
      if (dup && !form.dataset.sure) { form.dataset.sure = '1'; return fail(`You already have “${dup.title}”. Tap Add book again if this is another copy.`); }
      const book = { ...newBook(details, settings.addAs), ...draftCover };
      await saveBook(book);
      if (manualFor) { Object.assign(manualFor, { state: 'added', id: book.id }); keepWaiting(); }
      manualFor = null;
      tendSeries();
      visit({ to: 'add' });
      notify('success', 'Added to your library', book.title);
    } else {
      Object.assign(current, details, draftCover);
      await saveBook(current);
      openBook(current.id);
    }
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) flush();
  else if (isOpen('session', settings.session?.id) && settings.session.since) stayAwake();
});
matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => { applyTheme(); if (!sheet.open) render(); });

// ---------------------------------------------------------------- start
async function start() {
  try {
    books = await db.allBooks();
    settings = { ...DEFAULTS, ...(await db.getSetting('settings')) };
    stack = settings.waiting.map((w) => ({ key: ++stackNo, isbn: w.isbn, state: w.state, id: '' })).reverse();
    for (const { key } of seriesGroups(books)) {
      const kept = key && await db.getSetting(`series:${key}`);
      if (kept) volumes.set(key, kept);
    }
  } catch (e) {
    console.error(e);
    view.innerHTML = '<div class="panel empty"><h2>Your library couldn’t be opened</h2><p class="muted">Close the app completely and open it again. If you are using Private Browsing, switch to a normal tab.</p></div>';
    return;
  }
  applyTheme();
  render();
  handOver();
  tendSeries();
  let wide = innerWidth;
  addEventListener('resize', () => { if (innerWidth !== wide) { wide = innerWidth; if (!sheet.open) render(); } });
  addEventListener('online', tendSeries);
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    const hadOne = Boolean(navigator.serviceWorker.controller);
    const reg = await navigator.serviceWorker.register('sw.js').catch(() => null);
    const offer = () => { if (reg.waiting && hadOne) notify('info', 'A new version is ready', '', { label: 'Update', stay: true, run: () => reg.waiting.postMessage('update') }); };
    if (reg) {
      offer();
      reg.addEventListener('updatefound', () => reg.installing?.addEventListener('statechange', offer));
    }
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadOne && !reloaded) { reloaded = true; flush(); location.reload(); } });
  }
}
start();
