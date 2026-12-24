// What a typed search means: "videos of Sana last month" is a type, a person and dates.
// Folders, file names, cameras and months are found as words already, so they stay words. No DOM.
import { find, iso, plain, readAsk } from "./library-search-data-v3.js";

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const M = `(${MONTHS.flatMap((name) => [name, name.slice(0, 3)]).join("|")}|sept)`;
const Y = "((?:19|20)\\d\\d)";
const D = "(\\d\\d?)(?:st|nd|rd|th)?";
const monthOf = (text) => MONTHS.findIndex((name) => name.startsWith(text.slice(0, 3)));

const oneDay = (y, m, d) => {
  const real = new Date(Date.UTC(y, m, d)); // 30 February and month 13 roll over
  return real.getUTCDate() === Number(d) && real.getUTCMonth() === Number(m) ? { from: iso(y, m, d), to: iso(y, m, d) } : null;
};
const years = (a, b = a) => ({ from: `${a}-01-01`, to: `${b}-12-31` });
const today = (now) => [now.getFullYear(), now.getMonth(), now.getDate()];
// Weeks begin on Monday.
const PERIODS = {
  week: ([y, m, d], back, now) => {
    const monday = d - ((now.getDay() + 6) % 7) - 7 * back;
    return { from: iso(y, m, monday), to: iso(y, m, monday + 6) };
  },
  month: ([y, m], back) => ({ from: iso(y, m - back, 1), to: iso(y, m - back + 1, 0) }),
  year: ([y], back) => years(y - back),
};
const SINCE = {
  day: ([y, m, d], n) => iso(y, m, d - n + 1),
  week: ([y, m, d], n) => iso(y, m, d - 7 * n + 1),
  month: ([y, m, d], n) => iso(y, m - n, d),
  year: ([y, m, d], n) => iso(y - n, m, d),
};

// The first that fits counts. Each gets what it found, and the time now.
const DATES = [
  [`${Y}-(\\d\\d)-(\\d\\d)`, ([y, m, d]) => oneDay(y, m - 1, d)],
  [`${D} ${M} ${Y}`, ([d, m, y]) => oneDay(y, monthOf(m), d)],
  [`${M} ${D} ${Y}`, ([m, d, y]) => oneDay(y, monthOf(m), d)],
  [`${M} ${Y}`, ([m, y]) => PERIODS.month([y, monthOf(m)], 0)],
  [`${Y} ?(?:-|to|until) ?${Y}`, ([a, b]) => (a <= b ? years(a, b) : null)],
  [`before ${Y}`, ([y]) => ({ from: "", to: `${y - 1}-12-31` })],
  [`until ${Y}`, ([y]) => ({ from: "", to: `${y}-12-31` })],
  [`after ${Y}`, ([y]) => ({ from: `${Number(y) + 1}-01-01`, to: "" })],
  [`since ${Y}`, ([y]) => ({ from: `${y}-01-01`, to: "" })],
  ["today", (_, now) => oneDay(...today(now))],
  ["yesterday", (_, now) => { const [y, m, d] = today(now); return { from: iso(y, m, d - 1), to: iso(y, m, d - 1) }; }],
  ["(this|last) (week|month|year)", ([which, unit], now) => PERIODS[unit](today(now), which === "last" ? 1 : 0, now)],
  ["(?:last|past) (\\d\\d?) (day|week|month|year)s?", ([n, unit], now) => ({ from: SINCE[unit](today(now), Number(n)), to: iso(...today(now)) })],
  [Y, ([y]) => years(y)],
].map(([text, make]) => [new RegExp(` ${text} `), make]);

const KINDS = { video: /^(videos?|clips?|movies?)$/, photo: /^(photos?|pictures?|pics?|images?)$/, raw: /^raws?$/ };
const LIKED = /^(favou?rites?|liked|hearted)$/;
const FILLER = /^(of|with|from|in|on|at|and|the|my|taken|by)$/;

// Takes what `re` finds out of " a b c ".
const cut = (text, found) => text.replace(found, " ");

function takeDate(text, now) {
  for (const [re, make] of DATES) {
    const m = text.match(re);
    const dates = m && make(m.slice(1), now);
    if (dates) return { text: cut(text, m[0]), dates };
  }
  return { text, dates: null };
}

// The longest name first, so that "Sana Khan" is not "Sana". A name that two people have is nobody's.
function takePeople(text, people = []) {
  const who = [];
  let left = text;
  const names = Map.groupBy(people, (p) => plain(p.name));
  for (const [name, [person, twin]] of [...names].sort((a, b) => b[0].length - a[0].length)) {
    if (!name || twin || !left.includes(` ${name} `)) continue;
    who.push(person.id);
    left = cut(left, ` ${name} `);
  }
  return { text: left, who };
}

// The question with filters, or null when it is only words.
export function understand(q, index, now = new Date()) {
  const typed = q.replace(/,/g, " ").split(/\s+/).filter(Boolean);
  const people = takePeople(` ${typed.map(plain).join(" ")} `, index?.people);
  const { text, dates } = takeDate(people.text, now);
  const words = text.split(" ").filter(Boolean);
  const type = Object.keys(KINDS).filter((k) => words.some((w) => KINDS[k].test(w)));
  const fav = words.some((w) => LIKED.test(w)) ? "1" : "";
  if (!people.who.length && !dates && !type.length && !fav) return null;
  const rest = new Set(words.filter((w) => !FILLER.test(w) && !LIKED.test(w) && !type.some((k) => KINDS[k].test(w))));
  return { ...readAsk(""), ...dates, who: people.who, type, fav, q: typed.filter((w) => rest.has(plain(w))).join(" ") };
}

// What Enter does. A folder of that name wins, and so do words that find more than the filters.
// When both find nothing, the filters show as chips, and each can be taken away.
export function answer(q, index, base, now) {
  const words = { ...base, q };
  const meant = index && understand(q, index, now);
  if (!meant || find(index, { ...readAsk(""), q }).folders.length) return words;
  const both = join(base, meant);
  return !find(index, both).files.length && find(index, words).files.length ? words : both;
}

// Filters that were on stay on; a date that was typed replaces the one before.
export function join(base, meant) {
  const all = (key) => [...new Set([...base[key], ...meant[key]])];
  const dates = meant.from || meant.to ? meant : base;
  return { ...base, q: meant.q, from: dates.from, to: dates.to, type: all("type"), who: all("who"), fav: base.fav || meant.fav };
}
