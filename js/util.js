// DOM helpers, French formatters and small shared components.
// Every external string (club names, market labels) is inserted as text, never as HTML.

import { ui } from './data.js';

export const $ = (sel, root = document) => root.querySelector(sel);

export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function svg(tag, attrs, ...children) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs ?? {})) if (v !== null && v !== undefined && v !== false) el.setAttribute(k, v);
  for (const c of children.flat(Infinity)) if (c !== null && c !== undefined && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c)));
  return el;
}

// ---------- formatters ----------------------------------------------------------------
const formats = new Map(); // creating a formatter is slow, and a match sheet prints a thousand figures
const nf = (d) => formats.get(d) ?? formats.set(d, new Intl.NumberFormat('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d })).get(d);
const longDay = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const shortDay = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const dayMonth = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const clock = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' });
const stamp = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' });
const parisDate = new Intl.DateTimeFormat('en-GB', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Europe/Paris' });
const noon = (ymd) => new Date(`${ymd}T12:00:00Z`);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** The clock of the reader. An object, so that the tests can replace it. */
export const reader = { now: () => Date.now() };

/** The calendar day in Paris, « 2026-12-27 », `shift` days from now. */
export function parisDay(shift = 0) {
  const part = Object.fromEntries(parisDate.formatToParts(new Date(reader.now())).map((x) => [x.type, x.value]));
  const day = noon(`${part.year}-${part.month}-${part.day}`);
  day.setUTCDate(day.getUTCDate() + shift);
  return day.toISOString().slice(0, 10);
}

export const fmt = {
  num: (x, d = 2) => (x == null ? '–' : nf(d).format(x)),
  int: (x) => (x == null ? '–' : nf(0).format(x)),
  pct: (x, d = 0) => (x == null ? '–' : `${nf(d).format(100 * x)}\u00a0%`),
  /** A probability. Never shown as certain nor as impossible because of the rounding; one decimal below 10 %. */
  p(x, d = x < 0.1 ? 1 : 0) {
    if (x == null) return '–';
    const text = fmt.pct(x, d);
    if (x < 1 && text === fmt.pct(1, d)) return `> ${fmt.pct(1 - 10 ** (-d - 2), d)}`;
    return x > 0 && text === fmt.pct(0, d) ? `< ${fmt.pct(10 ** (-d - 2), d)}` : text;
  },
  odd: (x) => (x == null ? '–' : nf(2).format(x)),
  signed: (x, d = 1) => (x == null ? '–' : `${x > 0 ? '+' : x < 0 ? '−' : ''}${nf(d).format(Math.abs(100 * x))} %`),
  points: (x, d = 1) => `${nf(d).format(100 * x)} ${Math.abs(100 * x) >= 2 ? 'points' : 'point'}`,
  day: (ymd) => cap(longDay.format(noon(ymd))),
  dayMonth: (ymd) => dayMonth.format(noon(ymd)),
  dayShort: (ymd) => shortDay.format(noon(ymd)),
  time: (iso) => (iso ? clock.format(new Date(iso)) : '–'),
  stamp: (iso) => (iso ? stamp.format(new Date(iso)) : '–'),
  season: (s) => `${s}-${String((Number(s) + 1) % 100).padStart(2, '0')}`,
  score: (s) => s.replace('-', ' - '),
  ago(iso) {
    const min = Math.round((Date.now() - Date.parse(iso)) / 60000);
    if (min < 1) return 'à l’instant';
    if (min < 60) return `il y a ${min} min`;
    const hrs = Math.round(min / 60);
    return hrs < 48 ? `il y a ${hrs} h` : `il y a ${Math.round(hrs / 24)} j`;
  },
};

// ---------- tooltip -------------------------------------------------------------------
const tip = () => $('#tooltip');

export function hideTip() {
  const el = tip();
  if (el) el.hidden = true;
}

export function bindTip(el, build) {
  const place = (x, y) => {
    const t = tip();
    const r = t.getBoundingClientRect();
    t.style.left = `${Math.max(8, Math.min(window.innerWidth - r.width - 8, x + 14))}px`;
    t.style.top = `${Math.max(8, Math.min(window.innerHeight - r.height - 8, y + 14))}px`;
  };
  const show = (x, y) => {
    const t = tip();
    t.textContent = '';
    t.append(...[build()].flat());
    t.hidden = false;
    place(x, y);
  };
  el.addEventListener('pointerenter', (e) => show(e.clientX, e.clientY));
  el.addEventListener('pointermove', (e) => place(e.clientX, e.clientY));
  el.addEventListener('pointerleave', hideTip);
  el.addEventListener('focus', () => {
    const r = el.getBoundingClientRect();
    show(r.left + r.width / 2, r.top + r.height / 2);
  });
  el.addEventListener('blur', hideTip);
}

// ---------- components ----------------------------------------------------------------
const width = (p) => `width:${Math.max(0, Math.min(100, 100 * p))}%`;

export function meter(p, label) {
  return h('div', { class: 'meter', role: 'img', 'aria-label': label ?? `Probabilité ${fmt.p(p)}` }, h('span', { style: width(p) }));
}

/** The two key figures of a selection of the day, each with its caption under it: the probability first, then the price. */
export function keyFigures(p, odd, oddCaption = 'Cote Winamax') {
  const figure = (caption, value) => h('div', null, h('dt', null, caption), h('dd', null, value));
  return h('dl', { class: 'bet-figs' }, figure('Probabilité', fmt.p(p)), figure(oddCaption, fmt.odd(odd)));
}

/** A price, « – » when there is none. `caption` names where the price comes from. */
export function oddChip(odd, caption) {
  return h('span', { class: 'oddchip' }, fmt.odd(odd), caption ? h('small', null, ` ${caption}`) : null);
}

/**
 * A row of a list: what it is and what is said right under it, the probability and the price in the two figure columns at the
 * right edge, then the quiet lines on the full width. Without a probability, or without either, the first column takes the room.
 * `pCaption`, `oddCaption`: small words under the figures. `after`: what opens on demand at the end of the row.
 */
export function figureRow({ name, under, p = null, pCaption, odd = null, oddCaption, lines, after }) {
  const figures = p != null ? ' has-p' : odd != null ? ' has-odd' : '';
  const more = [lines].flat(Infinity).filter(Boolean);
  return h(
    'li',
    { class: `lo${figures}` },
    h('span', { class: 'lo-main' }, h('b', null, name), under ? h('span', null, under) : null),
    p != null ? h('span', { class: 'row-p' }, fmt.p(p), pCaption ? h('small', null, ` ${pCaption}`) : null) : null,
    figures ? oddChip(odd, odd == null ? null : oddCaption) : null,
    more.length ? h('span', { class: 'lo-more' }, more) : null,
    after,
  );
}

/** The three outcomes of a match side by side: probability first, Winamax price under it. */
export function x12Cells(p, odds) {
  const keys = [['h', '1'], ['d', 'N'], ['a', '2']];
  const fav = keys.reduce((best, [k]) => (p[k] > p[best] ? k : best), 'h');
  return h(
    'span',
    { class: 'x12' },
    keys.map(([k, short]) => h('span', { class: `ob${k === fav ? ' is-fav' : ''}` }, h('span', { class: 'ob-k' }, short), h('span', { class: 'ob-p' }, fmt.p(p[k], 0)), h('span', { class: 'ob-o' }, odds ? `cote ${fmt.odd(odds[k])}` : 'pas de cote'))),
  );
}

/** A section the visitor opens on demand. Its state survives the redraws of the page. */
export function fold(id, title, content, { open = false, hint } = {}) {
  return h(
    'details',
    { class: 'fold', id, open: ui.open[id] ?? open, ontoggle: (e) => (ui.open[id] = e.currentTarget.open) },
    h('summary', null, h('span', { class: 'fold-title' }, title), hint ? h('span', { class: 'fold-hint' }, hint) : null),
    h('div', { class: 'fold-body' }, content),
  );
}

/**
 * Value of a price: + when the odd is above the fair odd, − otherwise. Never colour alone.
 * `prudent` is the same value computed against Winamax's own current prices: when it is not positive,
 * a positive value is shown as unconfirmed (≈) rather than as a good price.
 */
export function evBadge(ev, d = 1, prudent = ev) {
  if (ev == null) return h('span', { class: 'ev neg' }, '–');
  if (ev > 0.001 && prudent != null && prudent <= 0.001) return h('span', { class: 'ev unsure', title: 'Valeur non confirmée : elle disparaît quand on la calcule avec les cotes Winamax du moment plutôt qu’avec la référence du marché, plus ancienne.' }, `≈ ${fmt.signed(ev, d)}`);
  if (ev > 0.001) return h('span', { class: 'ev pos', title: 'Cote Winamax supérieure à la cote juste' }, `${fmt.signed(ev, d)}`);
  return h('span', { class: 'ev neg', title: 'Cote Winamax inférieure à la cote juste' }, `${fmt.signed(ev, d)}`);
}

/**
 * The value of a price in words, rounded as the engine rounds it (« 27 centimes perdus par euro misé »).
 * `prudent`: same meaning as in evBadge, a gain that it does not confirm is not announced.
 */
export function returnWords(ev, prudent = ev) {
  if (ev == null) return null;
  const cents = Math.round(100 * Math.abs(ev));
  if (cents === 0) return 'en moyenne, à peu près la mise récupérée, sans gain';
  const s = cents > 1 ? 's' : '';
  if (ev < 0) return `en moyenne, ${cents} centime${s} perdu${s} par euro misé`;
  return prudent != null && prudent <= 0.001 ? 'valeur non confirmée par les cotes du moment' : `prix au-dessus de notre cote juste (${cents} centime${s} par euro), estimation incertaine`;
}

/** A realised return: a fact about settled or past bets, not a statement about a price (unlike evBadge). */
export function roiBadge(r, title = 'Rendement constaté') {
  if (r == null) return '–';
  return h('span', { class: `ev roi ${r > 0 ? 'pos' : 'neg'}`, title }, fmt.signed(r, 1));
}

/** `head`: a word, { r } for a column of figures, or { t, cls }. */
export function table(head, rows, { cls } = {}) {
  return h(
    'table',
    { class: cls ?? null },
    h('thead', null, h('tr', null, head.map((c) => (typeof c === 'string' ? h('th', null, c) : h('th', { class: c.cls ?? 'r' }, c.t ?? c.r))))),
    h('tbody', null, rows),
  );
}

export const kpi = (k, v, d) => h('div', { class: 'card kpi' }, h('div', { class: 'k' }, k), h('div', { class: 'v' }, v), h('div', { class: 'd' }, d));

/** A quiet line: explanations, and what a block says when it has nothing to show. */
export const note = (...c) => h('p', { class: 'note' }, c);

/** A page or a source the visitor can open outside the site. Anything else than a web address is shown as plain text. */
export const outLink = (url, text) => (/^https?:\/\//.test(url ?? '') ? h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, `${text} ↗`) : text);

/** Text to open on demand inside a section. */
export const more = (summary, ...content) => h('details', { class: 'more' }, h('summary', null, summary), h('div', { class: 'more-body' }, content));

export const td = (content, cls) => h('td', { class: cls ?? null }, content);
export const tdr = (content, cls) => h('td', { class: `r${cls ? ` ${cls}` : ''}` }, content);
