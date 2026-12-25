import * as db from './db.js';
import { STATUSES, ADD_AS, FILTERS, SORTS, today, toIsbn13, newBook, changeStatus, findDuplicate, select, yearSummary, makeBackup, mergeBackup } from './books.js';
import { searchBooks, findByIsbn } from './lookup.js';
import { spineColor, inkOn, coverFromBlob, coverFromUrl } from './covers.js';
import { startCamera, readPhoto } from './scanner.js';

const APP_VERSION = '1.4';
const $ = (sel, root = document) => root.querySelector(sel);
const view = $('#view'), sheet = $('#sheet');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const icon = (n, size = 'md', cls = '') => `<svg class="icon icon-${size} ${cls}" aria-hidden="true"><use href="gridiron/icons.svg#i-${n}"/></svg>`;
const plural = (n, one, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

const STATUS_ICON = { want: 'bookmark-simple', reading: 'book-open', finished: 'check-circle', stopped: 'pause' };
const DEFAULTS = { name: '', theme: 'auto', view: 'spines', sort: 'added', goal: 0, addAs: 'want', lastBackup: '', started: false };

let books = [];
let settings = { ...DEFAULTS };
const ui = { tab: 'library', filter: 'all', query: '', year: new Date().getFullYear() };
const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const onIPhone = /iPhone|iPad|iPod/.test(navigator.userAgent);

// ---------------------------------------------------------------- saving
async function saveSettings(patch) {
  Object.assign(settings, patch);
  await guard(db.setSetting('settings', settings));
}
async function saveBook(book) {
  book.updated = Date.now();
  const i = books.findIndex((b) => b.id === book.id);
  if (i < 0) books.push(book); else books[i] = book;
  await guard(db.putBook(book));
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

function applyTheme() {
  const auto = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  document.documentElement.dataset.theme = settings.theme === 'auto' ? auto : settings.theme;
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

function spine(b) {
  const thick = b.pages ? Math.min(3, Math.max(0, (b.pages - 150) / 200)).toFixed(2) : 1;
  const tall = [...b.title].reduce((t, c) => t + c.codePointAt(0), 0) % 4;
  return `<li><button class="spine" data-act="open" data-id="${b.id}" style="${paint(b)};--thick:${thick};--tall:${tall}" aria-label="${esc(b.title)}${b.author ? ` by ${esc(b.author)}` : ''}, ${STATUSES[b.status]}">
    ${b.status === 'reading' ? icon('bookmark-simple-fill', 'md', 'mark') : ''}<b>${esc(b.title)}</b></button></li>`;
}
const coverTile = (b) => `<li><button class="coverbtn" data-act="open" data-id="${b.id}">${cover(b)}<span class="t">${esc(b.title)}</span><span class="clip muted">${esc(b.author)}</span>${badge(b)}</button></li>`;
const shelfOf = (list) => (settings.view === 'spines' ? `<ul class="shelf">${list.map(spine).join('')}</ul>` : `<ul class="covers">${list.map(coverTile).join('')}</ul>`);

// ---------------------------------------------------------------- screens
function render() {
  document.title = libraryName();
  $('#tabs').hidden = !settings.started;
  document.querySelectorAll('.tabbtn').forEach((b) => (b.dataset.tab === ui.tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  if (!settings.started) view.innerHTML = onIPhone && !installed && !ui.browseAnyway ? installHtml() : welcomeHtml();
  else if (ui.tab === 'year') view.innerHTML = yearHtml();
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
  ${icon('books', 'lg', 'icon-accent')}
  <h1>Every book you own, in your pocket</h1>
  <p class="muted">Scan the barcodes on your shelves, keep track of what you’re reading, and never buy the same book twice.</p>
  <label class="field-group"><span class="field-label">Whose Moonshelf is this?</span>
    <input class="input" name="name" autocomplete="given-name" autocapitalize="words" maxlength="40" placeholder="First name"></label>
  <button class="btn btn-primary wide">Open Moonshelf</button>
  <button type="button" class="btn wide" data-act="restore">${icon('upload-simple')}Restore from a backup</button></form>`;

function libraryHtml() {
  const reading = books.filter((b) => b.status === 'reading').sort((a, b) => b.updated - a.updated);
  const stale = books.length >= 10 && (!settings.lastBackup || Date.now() - Date.parse(settings.lastBackup) > 30 * 864e5);
  return `<header class="row"><h1 class="grow">${esc(libraryName())}</h1>
      <button class="btn btn-icon btn-ghost" data-act="settings" aria-label="Settings">${icon('gear', 'lg')}</button></header>
    ${stale ? `<div class="banner info">${icon('info')}<div class="b-body"><div class="b-title">Keep a copy of your library</div><div class="b-msg">It lives only on this phone. ${settings.lastBackup ? 'Your last backup is over a month old.' : 'There is no backup yet.'}</div></div><button class="btn" data-act="backup">Back up</button></div>` : ''}
    ${reading.length ? `<section class="panel" aria-label="Reading now">${reading.slice(0, 3).map((b) => `<div class="now"><button class="open" data-act="open" data-id="${b.id}">${cover(b, 'w-row')}<span class="grow"><strong class="clip">${esc(b.title)}</strong>
        <span class="small muted clip">${b.pages ? `Page ${b.page} of ${b.pages}` : b.page ? `Page ${b.page}` : esc(b.author)}</span>${b.pages ? bar(progress(b), `Progress in ${b.title}`) : ''}</span></button>
        <button class="btn" data-act="open" data-id="${b.id}" data-focus="page" aria-label="Update page for ${esc(b.title)}">Update</button></div>`).join('')}</section>` : ''}
    ${books.length ? `<div class="adorn">${icon('magnifying-glass', 'sm', 'l')}<input class="input has-l" type="search" id="search" value="${esc(ui.query)}" placeholder="Search your books" aria-label="Search your books" enterkeyhint="search"></div>
    <div class="filters" role="group" aria-label="Show">${Object.entries(FILTERS).map(([k, f]) => {
      const n = books.filter(f.test).length;
      return n || k === 'all' ? `<button class="btn" data-act="filter" data-k="${k}" aria-pressed="${ui.filter === k}">${f.label} <span class="count">${n}</span></button>` : '';
    }).join('')}</div>
    <div class="row"><label class="grow"><span class="sr-only">Sort by</span><span class="adorn"><select class="select" data-set="sort">${Object.entries(SORTS).map(([k, s]) => `<option value="${k}" ${settings.sort === k ? 'selected' : ''}>${s.label}</option>`).join('')}</select>${icon('caret-down', 'sm', 'r')}</span></label>
      <div class="btn-group" role="group" aria-label="View"><button class="btn btn-icon" data-act="view" data-k="spines" aria-pressed="${settings.view === 'spines'}" aria-label="Spines">${icon('books')}</button><button class="btn btn-icon" data-act="view" data-k="covers" aria-pressed="${settings.view === 'covers'}" aria-label="Covers">${icon('squares-four')}</button></div></div>` : ''}
    <section id="shelf" aria-label="Books"></section>`;
}

function renderShelf() {
  const list = select(books, { filter: ui.filter, sort: settings.sort, query: ui.query });
  let html;
  if (!books.length) html = `<div class="panel empty">${icon('barcode', 'lg', 'icon-accent')}<h2>Your shelves are empty</h2><p class="muted">Grab a book and point your camera at the barcode on the back.</p><button class="btn btn-primary" data-act="add">Scan your first book</button></div>`;
  else if (!list.length) html = `<div class="panel empty"><h2>${ui.query ? 'No matches in your library' : 'Nothing here yet'}</h2><p class="muted">${ui.query ? `Nothing you’ve saved matches “${esc(ui.query)}”.` : `No books are marked “${FILTERS[ui.filter].label}”.`}</p>${ui.query ? '<button class="btn" data-act="find-new">Look it up to add it</button>' : ''}</div>`;
  else html = shelfOf(list);
  $('#shelf').innerHTML = html;
}

function yearHtml() {
  const y = yearSummary(books, ui.year), thisYear = new Date().getFullYear();
  const goal = ui.year === thisYear ? settings.goal : 0;
  const month = (m) => new Date(2000, m - 1, 1).toLocaleDateString(undefined, { month: 'long' });
  return `<header class="row"><button class="btn btn-icon" data-act="year" data-d="-1" aria-label="Previous year">${icon('caret-left')}</button><h1 class="grow" style="text-align:center">${ui.year}</h1>
      <button class="btn btn-icon" data-act="year" data-d="1" aria-label="Next year" ${ui.year >= thisYear ? 'disabled' : ''}>${icon('caret-right')}</button></header>
    <div class="stats"><div class="card"><span class="num">${y.count}</span><span class="meta">${y.count === 1 ? 'book' : 'books'} finished</span></div>
      <div class="card"><span class="num">${y.pages.toLocaleString()}</span><span class="meta">pages read</span></div>
      <div class="card"><span class="num">${y.rating ? y.rating.toFixed(1) : '–'}</span><span class="meta">average stars</span></div></div>
    ${ui.year === thisYear ? `<section class="panel stack">${goal ? `<div><div class="progress-meta"><span>${y.count >= goal ? 'Goal reached' : `${plural(goal - y.count, 'book')} to go`}</span><span>${y.count} of ${goal}</span></div>${bar(Math.min(100, Math.round((y.count / goal) * 100)), 'Reading goal')}</div>` : ''}
      <label class="row"><span class="grow">Reading goal for ${thisYear}</span><input class="input input-mono" style="width:calc(var(--control-h) * 2)" type="number" inputmode="numeric" min="0" max="999" data-set="goal" value="${settings.goal || ''}" placeholder="None"></label></section>` : ''}
    ${y.months.length ? y.months.map((m) => `<section class="stack"><h2>${month(m.month)} <span class="count">${m.books.length}</span></h2>${shelfOf(m.books)}</section>`).join('')
      : `<div class="panel empty">${icon('flag', 'lg', 'icon-accent')}<h2>No finished books in ${ui.year}</h2><p class="muted">When you mark a book as finished, it lands here under the month you finished it.</p></div>`}`;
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
sheet.addEventListener('close', () => { onSheetClose?.(); onSheetClose = null; sheet.innerHTML = ''; render(); });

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

function openBook(id, focus) {
  flush();
  current = structuredClone(books.find((b) => b.id === id));
  openSheet('Book', bookHtml(current));
  onSheetClose = flush;
  if (focus) $(`[data-f="${focus}"]`, sheet)?.focus();
}
function refreshBook() {
  const body = $('.body', sheet), top = body.scrollTop;
  body.innerHTML = bookHtml(current);
  body.scrollTop = top;
}
const field = (label, f, attrs, value = current[f]) => `<label class="field-group"><span class="field-label">${label}</span><input class="input" data-f="${f}" value="${esc(value || '')}" ${attrs}></label>`;

function bookHtml(b) {
  const num = 'type="number" inputmode="numeric" min="0" max="20000"';
  return `<div class="hero">${cover(b, 'w-lg')}<div class="grow stack"><h2>${esc(b.title)}</h2><p>${esc(b.author) || '<span class="muted">Author not set</span>'}</p>
      <p class="small muted">${[b.year, b.pages && plural(b.pages, 'page')].filter(Boolean).join(', ')}</p></div></div>
    <div class="four" role="group" aria-label="Status">${Object.entries(STATUSES).map(([k, label]) => `<button class="btn" data-act="status" data-k="${k}" aria-pressed="${b.status === k}">${icon(STATUS_ICON[k])}${label}</button>`).join('')}</div>
    ${b.status === 'reading' ? `<div class="stack"><div class="two">${field('I’m on page', 'page', num)}${field('Pages in the book', 'pages', num)}</div>${b.pages ? `<div id="prog">${bar(progress(b), 'Progress')}</div>` : ''}</div>` : ''}
    <div class="field-group"><span class="field-label" id="rate">My rating</span><div class="stars" role="group" aria-labelledby="rate">${[1, 2, 3, 4, 5].map((n) => `<button class="btn btn-ghost ${n <= b.rating ? 'on' : ''}" data-act="rate" data-n="${n}" aria-pressed="${n === b.rating}" aria-label="${plural(n, 'star')}">${icon(n <= b.rating ? 'star-fill' : 'star', 'lg')}</button>`).join('')}</div></div>
    <label class="field-group"><span class="field-label">Notes</span><textarea class="textarea" data-f="notes" rows="4" placeholder="What stayed with you?">${esc(b.notes)}</textarea></label>
    <div class="two">${field('Started', 'startedOn', 'type="date"')}${field('Finished', 'finishedOn', 'type="date"')}</div>
    <div class="panel stack"><label class="switch-row"><span>I own this book</span><button class="switch" role="switch" data-act="owned" aria-checked="${b.owned}" aria-label="I own this book"></button></label>
      ${b.owned ? `${field('Lent to', 'lentTo', 'maxlength="60" placeholder="Nobody" autocapitalize="words"')}${b.lentTo ? `<div class="row"><span class="grow small muted">${b.lentOn ? `Since ${esc(new Date(`${b.lentOn}T12:00`).toLocaleDateString(undefined, { dateStyle: 'medium' }))}` : ''}</span><button class="btn" data-act="returned">${icon('check')}It’s back</button></div>` : ''}` : ''}</div>
    <div class="stack"><button class="btn wide" data-act="edit">${icon('pencil-simple')}Edit details or cover</button>
      <button class="btn btn-danger wide" data-act="delete">${icon('trash')}Remove from library</button></div>`;
}

function editHtml(b, isNew) {
  const v = (f) => esc(b[f] || '');
  return `<form class="stack" data-form="${isNew ? 'manual' : 'edit'}">
    <div class="hero">${b.id ? cover(b, 'w-lg') : ''}<label class="btn">${icon('camera')}${b.cover ? 'Change cover' : 'Add a cover photo'}<input class="sr-only" type="file" accept="image/*" data-file="cover"></label></div>
    <label class="field-group"><span class="field-label">Title</span><input class="input" name="title" required maxlength="300" value="${v('title')}" autocapitalize="words"></label>
    <label class="field-group"><span class="field-label">Author</span><input class="input" name="author" maxlength="300" value="${v('author')}" autocapitalize="words"></label>
    <div class="two"><label class="field-group"><span class="field-label">Pages</span><input class="input" name="pages" type="number" inputmode="numeric" min="0" max="20000" value="${v('pages')}"></label>
      <label class="field-group"><span class="field-label">Year</span><input class="input" name="year" type="number" inputmode="numeric" min="0" max="2100" value="${v('year')}"></label></div>
    <label class="field-group"><span class="field-label">ISBN</span><input class="input input-mono" name="isbn" inputmode="numeric" maxlength="20" value="${v('isbn')}"><span class="field-help">The number under the barcode. Leave it empty if there isn’t one.</span></label>
    ${isNew ? addAsHtml() : ''}
    <p class="field-error" id="form-error" role="alert" hidden></p>
    <button class="btn btn-primary wide">${isNew ? 'Add book' : 'Save details'}</button></form>`;
}
const addAsHtml = () => `<label class="field-group"><span class="field-label">Add books as</span><span class="adorn"><select class="select" data-set="addAs">${Object.entries(ADD_AS).map(([k, a]) => `<option value="${k}" ${settings.addAs === k ? 'selected' : ''}>${a.label}</option>`).join('')}</select>${icon('caret-down', 'sm', 'r')}</span></label>`;
let draftCover = null;

// --- adding
// Scanning and searching run side by side, so each keeps its own turn number,
// and every book on offer has its own key.
const offers = new Map();
let offerKey = 0, scanNo = 0, searchNo = 0;
function openAdd(query = '') {
  current = null;
  offers.clear();
  openSheet('Add a book', `<div class="stack"><div class="cam" id="cam"><video playsinline muted aria-label="Camera"></video><div class="msg" id="cam-msg">Starting the camera…</div></div>
      <div id="scan" role="status"><p class="muted">Point the camera at the barcode on the back cover.</p></div>
      <label class="btn">${icon('camera')}Take a photo of the barcode<input class="sr-only" type="file" accept="image/*" capture="environment" data-file="barcode"></label></div>
    ${addAsHtml()}
    <form class="stack" data-form="search"><label class="field-group"><span class="field-label">Or search by title, author or ISBN</span><input class="input" type="search" name="q" value="${esc(query)}" enterkeyhint="search" autocomplete="off"></label>
      <button class="btn wide">${icon('magnifying-glass')}Search</button></form>
    <div id="results" role="status"></div>
    <button class="btn wide" data-act="manual">${icon('pencil-simple')}Type in the details myself</button>`);
  let stop = null, closed = false;
  onSheetClose = () => { closed = true; stop?.(); };
  startCamera($('video', sheet), onScan).then((s) => {
    if (closed) return s();
    stop = s;
    $('#cam-msg').hidden = true;
  }).catch((e) => {
    if (closed) return;
    $('#cam').classList.add('off');
    $('#cam-msg').textContent = e.name === 'NotAllowedError'
      ? 'Camera access is off. Turn it on in Settings, or take a photo of the barcode below.'
      : 'The camera isn’t available here. Take a photo of the barcode below, or search instead.';
  });
  if (query) runSearch(query);
}

async function onScan(code) {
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
  if (!q.trim()) return;
  if (toIsbn13(q)) { onScan(q); box.innerHTML = ''; $('#scan').scrollIntoView({ block: 'center' }); return; }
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
  const book = newBook(hit, settings.addAs);
  await saveBook(book);
  btn.outerHTML = `<button class="btn" data-act="open" data-id="${book.id}">${icon('check')}Added</button>`;
  // The picture can take a moment, so it is fetched after the book is safely stored.
  const art = await coverFromUrl(hit.coverUrl);
  const saved = books.find((b) => b.id === book.id);
  if (art && saved && !saved.cover) {
    await saveBook({ ...saved, ...art });
    if (current?.id === book.id && !current.cover) { Object.assign(current, art); if (sheet.open) $('.hero .cover', sheet)?.replaceWith(document.createRange().createContextualFragment(cover(current, 'w-lg'))); }
    if (!sheet.open) render();
  }
}

// --- settings
function openSettings() {
  const themes = { auto: 'Match my phone', light: 'Light', dark: 'Dark', hc: 'High contrast' };
  openSheet('Settings', `<label class="field-group"><span class="field-label">Whose Moonshelf is this?</span><input class="input" data-set="name" maxlength="40" value="${esc(settings.name)}" autocapitalize="words"></label>
    <label class="field-group"><span class="field-label">Appearance</span><span class="adorn"><select class="select" data-set="theme">${Object.entries(themes).map(([k, l]) => `<option value="${k}" ${settings.theme === k ? 'selected' : ''}>${l}</option>`).join('')}</select>${icon('caret-down', 'sm', 'r')}</span></label>
    <div class="panel stack"><h3>Backup</h3><p class="small muted">Your ${plural(books.length, 'book')} ${books.length === 1 ? 'lives' : 'live'} only on this phone. Save a backup to iCloud Drive now and then. ${settings.lastBackup ? `Last backup: ${esc(new Date(`${settings.lastBackup}T12:00`).toLocaleDateString(undefined, { dateStyle: 'medium' }))}.` : 'No backup yet.'}</p>
      <button class="btn btn-primary wide" data-act="backup">${icon('download-simple')}Save a backup</button>
      <button class="btn wide" data-act="restore">${icon('upload-simple')}Restore from a backup</button></div>
    <div class="panel stack small muted"><h3>About</h3><p>Moonshelf ${APP_VERSION}, built on Gridiron 1.0.1.</p><p>Book details and covers come from Open Library. Searches and scanned book numbers are sent there; your library, notes and ratings never leave this phone.</p>
      <p>Typeface: IBM Plex, SIL Open Font License 1.1. Icons: Phosphor, MIT License. Barcode reader: zxing-wasm, MIT License, and zxing-cpp, Apache License 2.0.</p></div>`);
}

async function backup() {
  flush();
  const file = new File([JSON.stringify(makeBackup(books, { name: settings.name, goal: settings.goal }))], `moonshelf-${today()}.json`, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); } catch (e) {
      if (e.name !== 'AbortError') notify('danger', 'The backup was not saved', 'Try again from Settings.');
      return;
    }
  } else {
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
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
    await saveSettings({ started: true, name: settings.name || String(data.settings?.name ?? '').slice(0, 40), goal: settings.goal || Math.min(999, Math.max(0, Math.round(Number(data.settings?.goal) || 0))) });
    if (sheet.open) sheet.close(); else render();
    notify('success', 'Backup restored', changed.length ? `${plural(changed.length, 'book')} added or updated.` : 'Everything in it was already here.');
  };
  input.click();
}

// ---------------------------------------------------------------- events
const actions = {
  tab: (d) => { ui.tab = d.tab; render(); scrollTo(0, 0); },
  add: () => openAdd(),
  'find-new': () => openAdd(ui.query),
  open: (d) => openBook(d.id, d.focus),
  close: () => sheet.close(),
  settings: openSettings,
  backup, restore,
  'browse-anyway': () => { ui.browseAnyway = true; render(); },
  filter: (d) => { ui.filter = d.k; ui.query = ''; const x = $('.filters').scrollLeft; render(); $('.filters').scrollLeft = x; },
  view: async (d) => { await saveSettings({ view: d.k }); render(); },
  year: (d) => { ui.year += +d.d; render(); },
  status: async (d) => { current = changeStatus(current, d.k); refreshBook(); await saveBook(current); },
  rate: async (d) => { current.rating = current.rating === +d.n ? 0 : +d.n; refreshBook(); await saveBook(current); },
  owned: async () => { current.owned = !current.owned; if (!current.owned) current.lentTo = current.lentOn = ''; refreshBook(); await saveBook(current); },
  returned: async () => { current.lentTo = current.lentOn = ''; refreshBook(); await saveBook(current); },
  'add-found': (d, btn) => addFound(+d.i, btn),
  edit: () => { flush(); draftCover = null; openSheet('Edit details', editHtml(current, false), { back: 'back-to-book', done: 'Cancel' }); },
  'back-to-book': () => openBook(current.id),
  manual: (d) => { draftCover = null; openSheet('Add by hand', editHtml({ isbn: d.isbn || '' }, true), { back: 'add', done: 'Cancel' }); },
  delete: async () => {
    const gone = current;
    clearTimeout(saveTimer); saveTimer = 0; current = null;
    await guard(db.deleteBook(gone.id));
    books = books.filter((b) => b.id !== gone.id);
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
    if (k === 'theme') applyTheme();
    if (k === 'sort') renderShelf();
    if (k === 'goal') render();
  }
  if (t.dataset.f === 'lentTo' || t.dataset.f === 'pages') { flush(); refreshBook(); }
  if (t.dataset.file && t.files[0]) {
    const file = t.files[0];
    t.value = '';
    if (t.dataset.file === 'barcode') {
      const code = await readPhoto(file).catch(() => null);
      if (code) onScan(code); else $('#scan').innerHTML = '<p>No barcode found in that photo. Fill the frame with the barcode and keep it sharp.</p>';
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
  if (form.dataset.form === 'search') { document.activeElement?.blur(); runSearch(data.q); }
  if (form.dataset.form === 'manual' || form.dataset.form === 'edit') {
    const isNew = form.dataset.form === 'manual';
    const isbn = data.isbn.trim() ? toIsbn13(data.isbn) : '';
    const fail = (msg) => { const p = $('#form-error'); p.innerHTML = `${icon('x-circle', 'sm')}${esc(msg)}`; p.hidden = false; };
    if (!data.title.trim()) return fail('Give the book a title.');
    if (isbn === null) return fail('That ISBN has a wrong digit. Check it against the back cover, or leave it empty.');
    const details = { title: data.title.trim(), author: data.author.trim(), pages: Math.round(+data.pages) || null, year: Math.round(+data.year) || null, isbn };
    if (isNew) {
      const dup = findDuplicate(books, details);
      if (dup && !form.dataset.sure) { form.dataset.sure = '1'; return fail(`You already have “${dup.title}”. Tap Add book again if this is another copy.`); }
      const book = { ...newBook(details, settings.addAs), ...draftCover };
      await saveBook(book);
      openAdd();
      notify('success', 'Added to your library', book.title);
    } else {
      Object.assign(current, details, draftCover);
      await saveBook(current);
      openBook(current.id);
    }
  }
});

document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => { applyTheme(); if (!sheet.open) render(); });

// ---------------------------------------------------------------- start
async function start() {
  try {
    books = await db.allBooks();
    settings = { ...DEFAULTS, ...(await db.getSetting('settings')) };
  } catch (e) {
    console.error(e);
    view.innerHTML = '<div class="panel empty"><h2>Your library couldn’t be opened</h2><p class="muted">Close the app completely and open it again. If you are using Private Browsing, switch to a normal tab.</p></div>';
    return;
  }
  applyTheme();
  render();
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
