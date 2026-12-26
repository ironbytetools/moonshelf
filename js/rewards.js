// Challenges and what they earn. Progress always comes from the library itself, so nothing needs
// counting twice; once something is earned its date is kept and it is never taken away.
import { today, minutesRead } from './books.js';

const finished = ({ books }) => books.filter((b) => b.status === 'finished');
const owned = ({ books }) => books.filter((b) => b.owned);
const inMonth = (books, month) => books.filter((b) => b.status === 'finished' && b.finishedOn.startsWith(month));

// id matches the drawing in art.js. "did" finishes the sentence "You …".
export const CHALLENGES = [
  { id: 'fern', name: 'Little fern', task: 'Put your first book on the shelf', did: 'put your first book on the shelf', goal: 1, count: (l) => owned(l).length },
  { id: 'candle', name: 'Candle', task: 'Finish a book', did: 'finished a book', goal: 1, count: (l) => finished(l).length },
  { id: 'mug', name: 'Mug of tea', task: 'Have 10 books on your shelf', did: 'filled your shelf with 10 books', goal: 10, count: (l) => owned(l).length },
  { id: 'cat', name: 'Sleepy cat', task: 'Finish 5 books', did: 'finished 5 books', goal: 5, count: (l) => finished(l).length },
  { id: 'quill', name: 'Quill and ink', task: 'Write notes about 5 books', did: 'wrote notes about 5 books', goal: 5, count: ({ books }) => books.filter((b) => b.notes.trim()).length },
  { id: 'starjar', name: 'Jar of stars', task: 'Rate 10 books', did: 'rated 10 books', goal: 10, count: ({ books }) => books.filter((b) => b.rating).length },
  { id: 'letter', name: 'Love letter', task: 'Lend a book to someone', did: 'lent a book to someone', goal: 1, count: ({ books }) => books.filter((b) => b.lentTo).length },
  { id: 'globe', name: 'Globe', task: 'Collect books by 10 authors', did: 'collected books by 10 authors', goal: 10, count: (l) => new Set(owned(l).map((b) => b.author.split(',')[0].trim().toLowerCase()).filter(Boolean)).size },
  { id: 'teapot', name: 'Teapot', task: 'Finish 3 books in one month', did: 'finished 3 books in one month', goal: 3, count: (l) => {
    const months = {};
    for (const b of finished(l)) if (b.finishedOn) months[b.finishedOn.slice(0, 7)] = (months[b.finishedOn.slice(0, 7)] || 0) + 1;
    return Math.max(0, ...Object.values(months));
  } },
  { id: 'hourglass', name: 'Hourglass', task: 'Finish a book of 500 pages or more', did: 'finished a book of 500 pages or more', goal: 1, count: (l) => finished(l).filter((b) => b.pages >= 500).length },
  { id: 'bookends', name: 'Moon bookends', task: 'Own every book in a series', did: 'collected every book in a series', goal: 1, count: ({ wholeSeries = 0 }) => wholeSeries },
  { id: 'lamp', name: 'Reading lamp', task: 'Finish 12 books', did: 'finished 12 books', goal: 12, count: (l) => finished(l).length },
  { id: 'lights', name: 'Fairy lights', task: 'Earn 3 monthly moons', did: 'earned 3 monthly moons', goal: 3, count: ({ earned }) => Object.keys(earned).filter((k) => /^\d{4}-\d\d$/.test(k)).length },
  { id: 'trophy', name: 'Trophy', task: 'Reach your reading goal for the year', did: 'reached your reading goal', goal: 1, needsGoal: true, count: (l) => (l.goal > 0 && finished(l).filter((b) => b.finishedOn.startsWith(l.day.slice(0, 4))).length >= l.goal ? 1 : 0) },
  { id: 'frame', name: 'Framed words', task: 'Save 5 favorite quotes', did: 'saved 5 favorite quotes', goal: 5, count: ({ books }) => books.reduce((n, b) => n + (b.quotes?.length || 0), 0) },
  { id: 'clock', name: 'Mantel clock', task: 'Spend 5 hours with the reading timer', did: 'spent 5 hours with the reading timer', goal: 5, count: ({ books }) => Math.floor(minutesRead(books) / 60) },
  { id: 'telescope', name: 'Telescope', task: 'Finish 25 books', did: 'finished 25 books', goal: 25, count: (l) => finished(l).length },
];

const any = (test) => (l, done) => done.filter((b) => test(b, l)).length;
const newAuthor = any((b, { books }) => b.author && !books.some((o) => o !== b && o.status === 'finished' && o.author === b.author && (!o.finishedOn || o.finishedOn < b.finishedOn)));
const waited = any((b) => Date.parse(b.finishedOn) - b.added > 30 * 864e5);
export const MONTHLY = [
  { name: 'Fresh start', task: 'Finish your first book of the year', goal: 1, count: any(() => true) },
  { name: 'Short and sweet', task: 'Finish a book under 250 pages', goal: 1, count: any((b) => b.pages && b.pages < 250) },
  { name: 'Someone new', task: 'Finish a book by an author who is new to you', goal: 1, count: newAuthor },
  { name: 'Dear diary', task: 'Finish a book and write a note about it', goal: 1, count: any((b) => b.notes.trim()) },
  { name: 'What happens next', task: 'Finish a book that’s part of a series', goal: 1, count: any((b) => b.series) },
  { name: 'Double feature', task: 'Finish 2 books', goal: 2, count: any(() => true) },
  { name: 'Big summer read', task: 'Finish a book of 300 pages or more', goal: 1, count: any((b) => b.pages >= 300) },
  { name: 'One for each hand', task: 'Finish 2 books', goal: 2, count: any(() => true) },
  { name: 'Worth the wait', task: 'Finish a book that’s been on your shelf for a month', goal: 1, count: waited },
  { name: 'A new voice', task: 'Finish a book by an author who is new to you', goal: 1, count: newAuthor },
  { name: 'Under the blanket', task: 'Finish a book of 300 pages or more', goal: 1, count: any((b) => b.pages >= 300) },
  { name: 'Last chapter', task: 'Finish one more book before the new year', goal: 1, count: any(() => true) },
];

export const progressOf = (c, library) => Math.min(c.goal, c.count(library));
export function monthly(library) {
  const month = library.day.slice(0, 7), c = MONTHLY[+month.slice(5) - 1];
  return { ...c, id: month, have: Math.min(c.goal, c.count(library, inMonth(library.books, month))) };
}
// Everything reached that hasn't been handed over yet. Moons come first because they count toward the lights.
export function newlyEarned(library) {
  const earned = { ...library.earned }, fresh = [];
  const m = monthly(library);
  if (!earned[m.id] && m.have >= m.goal) { earned[m.id] = library.day; fresh.push(m.id); }
  for (const c of CHALLENGES) if (!earned[c.id] && c.count({ ...library, earned }) >= c.goal) { earned[c.id] = library.day; fresh.push(c.id); }
  return { earned, fresh };
}
export function cleanEarned(e) {
  const known = new Set(CHALLENGES.map((c) => c.id));
  return Object.fromEntries(Object.entries(e && typeof e === 'object' ? e : {}).filter(([k, v]) => (known.has(k) || /^\d{4}-(0[1-9]|1[0-2])$/.test(k)) && /^\d{4}-\d\d-\d\d$/.test(v)));
}
export const libraryNow = (books, settings, wholeSeries) => ({ books, goal: settings.goal, earned: settings.earned, wholeSeries, day: today() });
