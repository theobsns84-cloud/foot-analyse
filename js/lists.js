// « D’autres paris du jour »: under the four tickets, the bets that follow them in each ranking, and the scorers of the day.
// One list at a time. A row says what a ticket says in short and opens the match sheet; it never suggests an amount.

import { store, ui, matchHash, contextItems, longRange } from './data.js';
import { h, fmt, note, oddChip } from './util.js';
import { scorersOfDay } from './players.js';

/**
 * key in picks.more, name of the chip, what the list holds, how it is ordered (see rankScore, pickCombine, pickFun and pickPepite
 * in src/picks/daily.js). A ticket kept by the stability rule may rank after the first row: no list « follows » its ticket.
 */
const BETS = [
  ['confiance', 'Confiances', () => 'Les autres paris les mieux classés, un seul par match, à 60\u00a0% de probabilité au moins et à une cote de 1,30 ou plus.', 'Ordre : probabilité, abaissée si nos sources divergent ou ont peu de données ; le prix compte un peu.'],
  ['combine', 'Combinés', () => 'Les autres combinés les mieux classés, sans match en commun entre eux, de 2 ou 3 matchs, à une cote de 2,00 ou plus.', 'Ordre : du plus probable au moins probable ; un troisième match compte pour un point de moins.'],
  ['fun', 'Funs', () => 'Les autres grosses cotes les mieux classées, un seul par match, de 4 à 15.', 'Ordre : résultat moyen par euro, abaissé si nos sources divergent ; la probabilité compte un peu.'],
  ['pepite', 'Pépites', () => `Les autres paris les mieux classés, un seul par match, à une cote de ${fmt.int(longRange().minOdd)} à ${fmt.int(longRange().maxOdd)} : ils perdent presque toujours.`, 'Ordre : résultat moyen par euro, le moins mauvais d’abord.'],
];
const KEPT = 'Le premier peut être mieux classé que la sélection du haut, conservée pour ne pas changer à chaque analyse.';

/**
 * How far the statistical model alone is from the figure it is set against, for the tickets and for the rows; null when unknown.
 * pCond may be the lowest estimate, drawn from the Winamax prices alone: pReference, when it exists, is the one to compare.
 */
export function sourceGap(sel) {
  if (sel.pModel == null) return null;
  const crossed = sel.pReference ?? sel.pCond;
  if (crossed == null) return null;
  const gap = Math.abs(crossed - sel.pModel) + 1e-9; // 0.64 - 0.56 is a little under 0.08 in binary
  return { crossed, level: gap >= 0.08 ? 'disagree' : gap >= 0.03 ? 'slight' : 'agree' };
}
const disagree = (x) => sourceGap(x)?.level === 'disagree';

/** What the visitor must know of a row: the match started since the analysis, something was reported about it (the sheet says what), our sources disagree. */
function marks(x) {
  const out = [
    Date.parse(x.kickoffUtc) <= Date.now() ? h('span', { class: 'flag' }, 'match commencé') : null,
    contextItems(store.byId.get(x.matchId)).length ? h('span', { class: 'flag is-info' }, 'à lire avant de parier') : null,
    disagree(x) ? h('span', { class: 'flag' }, 'sources en désaccord') : null,
  ].filter(Boolean);
  return out.length ? out : null;
}
/** The prices of these matches are not read again at the end of the analysis, unlike those of the tickets: the oldest reading is told. */
function readingNote(rows) {
  const at = rows.map((x) => store.byId.get(x.matchId)?.oddsFetchedAt).filter(Boolean).sort()[0];
  return at ? `Cotes relevées à partir du ${fmt.stamp(at)}. ` : null;
}
const where = (x) => `${x.matchLabel} · ${fmt.time(x.kickoffUtc)}`;
const fairOdd = (x) => (x >= 10 ? fmt.num(x, 1) : fmt.odd(x));
/** « Leeds +1,5 » alone may be read as a number of goals: a handicap is always named. */
const betName = (s) => [s.label, s.family === 'AH' && s.market ? h('small', null, ` ${s.market}`) : null];

function betRow(s, kind) {
  return h(
    'a',
    { class: 'row', href: matchHash(s.matchId) },
    h('span', { class: 'row-main' }, h('b', null, betName(s)), h('span', { class: 'row-match' }, where(s))),
    h('span', { class: 'row-p' }, fmt.p(s.p)),
    oddChip(s.odd),
    h('span', { class: 'row-more' }, marks(s), s.returnText, kind === 'pepite' && s.fairOdd != null ? h('span', { class: 'nowrap' }, ' Cote juste : ', h('b', null, fairOdd(s.fairOdd))) : null),
  );
}

/** Several matches: each leg opens its own. */
function comboRow(c, ticket) {
  const shared = c.legs.some((l) => ticket?.legs?.some((t) => t.matchId === l.matchId));
  return h(
    'div',
    { class: 'row' },
    h('span', { class: 'row-main' }, h('b', null, `Combiné de ${c.legs.length} paris`)),
    h('span', { class: 'row-p' }, fmt.p(c.p)),
    oddChip(c.odd),
    h('ul', { class: 'row-legs' }, c.legs.map((l) => h('li', null, h('a', { href: matchHash(l.matchId) }, h('b', null, betName(l)), h('span', { class: 'row-match' }, where(l)), h('span', null, `cote ${fmt.odd(l.odd)} · ${fmt.p(l.p)}`), marks(l))))),
    h('span', { class: 'row-more' }, c.returnText, shared ? ' Un de ses matchs est aussi dans le combiné du haut.' : null),
  );
}

function betList(day, key, intro, order, failed) {
  const { more } = day.picks;
  const rows = more[key];
  const bets = rows.flatMap((x) => x.legs ?? x);
  return [
    note(intro(), rows.length > 1 ? ` ${order}` : null, rows.length && day.picks[key]?.keptText ? ` ${KEPT}` : null),
    rows.length
      ? h('div', { class: 'card rows' }, rows.map((x) => (key === 'combine' ? comboRow(x, day.picks.combine) : betRow(x, key))))
      : h('p', { class: 'card empty' }, failed ?? more.reasons?.[key] ?? 'Aucun autre pari de ce type ce jour-là.'),
    note(rows.length ? 'Le pourcentage est la probabilité, la plus basse de nos estimations : la fiche du match peut en montrer une plus haute, donc une perte plus petite. Le chiffre à droite du pourcentage est la cote Winamax. ' : null, readingNote(bets), more.note),
    bets.some(disagree) ? note('« Sources en désaccord » : notre modèle statistique seul s’écarte d’au moins 8 points.') : null,
  ];
}

/**
 * The section of a day, null when the data has none of these lists (older analyses).
 * @param {string|null} failed what to say of an empty list when the readings of the day failed
 */
export function dayLists(day, failed) {
  const tabs = BETS.filter(([key]) => Array.isArray(day.picks.more?.[key])).map(([key, name, intro, order]) => [key, name, () => betList(day, key, intro, order, failed)]);
  const scorers = scorersOfDay(day.day, marks);
  if (scorers) tabs.push(['buteurs', 'Buteurs', () => scorers]);
  if (!tabs.length) return null;

  const section = h('section', { class: 'section', id: 'plus' });
  const draw = () => {
    const current = tabs.find(([key]) => key === ui.list) ?? tabs[0];
    const chips = tabs.map(([key, name]) => h('button', { type: 'button', id: `list-${key}`, 'aria-pressed': String(key === current[0]), onclick: () => choose(key) }, name));
    section.replaceChildren(
      h('h2', null, 'D’autres paris du jour'),
      ...(tabs.length > 1 ? [h('div', { class: 'chips', role: 'group', 'aria-label': 'Liste affichée' }, chips)] : []),
      ...current[2]().flat(Infinity).filter(Boolean),
    );
  };
  // Only this section is redrawn: what the visitor has unfolded in the tickets above stays as it is.
  const choose = (key) => {
    ui.list = key;
    draw();
    document.getElementById(`list-${key}`)?.focus({ preventScroll: true });
  };
  draw();
  return section;
}
