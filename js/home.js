// "Du jour": the four bets of the day, then the lists that follow them (lists.js).
// "Matchs": every fixture of the chosen day, the cups and the niche leagues apart.

import { store, ui, rerender, matchHash, contextItems, longRange } from './data.js';
import { h, fmt, evBadge, keyFigures, more, note, oddChip, parisDay, returnWords, x12Cells } from './util.js';
import { playersLink } from './players.js';
import { dayLists, sourceGap } from './lists.js';
import { sourceWeights } from './parameters.js';

/** name, class, rule */
const KINDS = {
  confiance: ['Confiance', 'conf', 'La sélection la plus fiable du jour une fois sa cote prise en compte, à 1,30 au moins.'],
  combine: ['Combiné', 'combi', 'Le combiné le plus probable atteignant une cote de 2,00, sur 2 ou 3 matchs différents, sauf si celui déjà affiché reste presque aussi bon.'],
  fun: ['Fun', 'fun', 'La grosse cote (4 à 15) la moins défavorable du jour.'],
  pepite: ['Pépite', 'pepite', ''], // rule: see pepiteRule, its limits come from the data
};

const DAY_MS = 24 * 3_600_000;

function calibrationNote(sel) {
  const c = sel.calibration;
  if (!c) return note('Pas assez de cas comparables dans les tests pour donner une fréquence observée.');
  if (c.text) return note(c.text);
  return note(`Dans les tests, ${fmt.pct(c.hitRate, 1)} des ${fmt.int(c.n)} sélections de ce type annoncées entre ${fmt.pct(c.lo)} et ${fmt.pct(c.hi)} sont passées.`);
}

/** The figure set against the model alone, named after what it rests on: see the learned weights. */
function besideModel(sel, p) {
  const name = sel.pReference == null ? 'la probabilité annoncée ici est de' : sourceWeights()?.marketAlone ? 'le calcul à partir des cotes du marché' : 'notre calcul principal';
  return `le modèle statistique seul donne ${fmt.p(sel.pModel)}, ${name} ${fmt.p(p)}.`;
}

function agreementNote(sel) {
  const gap = sourceGap(sel);
  if (!gap) return null;
  const lead = { disagree: 'Sources en désaccord : ', slight: 'Léger écart entre les sources : ', agree: 'Sources concordantes : ' }[gap.level];
  return note(lead, besideModel(sel, gap.crossed));
}

/** The selections of the day show the lowest of our estimates; the engine says which one it is and what the main one gives. */
const cautionNote = (sel) => (sel.cautionText ? note(sel.cautionText) : null);

const valueNote = (pick) => note('Valeur ', evBadge(pick.ev, 1, pick.evPrudent), ' : ce que le pari rapporte en moyenne par euro misé sur la durée. Négative, la cote paie moins que ce que vaut le pari.');

/** What a ticket says of its price, at the same place on the four of them: in words when the engine gives the sentence. */
const returnFact = (pick) => (pick.returnText ? h('li', { class: 'fact-wide' }, pick.returnText) : h('li', { class: 'fact-wide' }, 'Valeur ', evBadge(pick.ev, 1, pick.evPrudent)));

/** The selection already shown was kept although another one now ranks first: the engine says so in a sentence. */
const keptLine = (pick) => (pick.keptText ? h('p', { class: 'aside kept' }, pick.keptText) : null);

/** Only a price that was compared with those of other sites may be called the best one. */
function bestPriceLine(sel) {
  const b = sel.bestPrice;
  return b?.isBest ? h('p', { class: 'aside' }, 'Meilleure cote : ', h('b', null, fmt.odd(b.odd)), ` chez ${b.name} (${fmt.int(b.compared)} sites comparés)`) : null;
}

/** What surrounds the match of a selection (supporters banned…): information, one quiet line each. */
const contextLines = (sel) => contextItems(store.byId.get(sel.matchId)).map((i) => h('p', { class: 'aside' }, `${i.label} — ${i.status}`));

/** The sources that could not be checked for this match: their silence must not read as « nothing to report ». */
const uncheckedNote = (sel) => (store.byId.get(sel.matchId)?.blocks?.context?.items ?? []).filter((i) => i.type === 'unchecked').map((i) => note(`${i.label}.`));

/** When the prices of a selection were really read on Winamax (the oldest reading for an accumulator). */
function readingNote(sels) {
  const times = sels.map((s) => store.byId.get(s.matchId)?.oddsFetchedAt).filter(Boolean).sort();
  if (!times.length) return null;
  return note(sels.length > 1 ? `Cotes relevées sur Winamax à partir du ${fmt.stamp(times[0])}.` : `Cote relevée sur Winamax le ${fmt.stamp(times[0])}.`);
}

/** What to bet, then the match it is about, which opens its sheet. */
const betTitle = (pick) => [h('p', { class: 'bet-sel' }, pick.label), h('p', { class: 'bet-where' }, h('a', { class: 'bet-match', href: matchHash(pick.matchId) }, pick.matchLabel), pick.market ? ` · ${pick.market}` : null)];

function pepiteRule() {
  const { minOdd, maxOdd, minReturn } = longRange();
  const limit = minReturn === null ? '' : ` S’il fait perdre plus de ${fmt.int(-100 * minReturn)} centimes par euro misé, il n’y a pas de pépite.`;
  return `Parmi les paris simples à une cote de ${fmt.int(minOdd)} à ${fmt.int(maxOdd)}, celui qui fait perdre le moins en moyenne.${limit}`;
}

const INCOMPLETE = 'Analyse incomplète : aucun match de ce jour n’a pu être retenu.';

/**
 * What to say of an empty day because of a failed reading, else null: the usual reasons (« no reliable bet today ») would present
 * the failure as a judgement on the bets. The engine adds the cause when it knows it; otherwise the run lacks something and
 * matches were still to come.
 */
function failedDay(day) {
  const { pepite, pepiteReason } = day.picks;
  if (pepite || !/^Aucun match utilisable/.test(pepiteReason ?? '')) return null;
  if (pepiteReason.includes(' : ')) return pepiteReason;
  if (store.site.run?.complete !== false) return null;
  const pending = store.matches.some((m) => m.day === day.day && isMain(m) && !m.blocks?.context?.excludeFromPicks && m.kickoffUtc > store.site.generatedAt);
  return pending ? INCOMPLETE : null;
}

function slip(kind, when, body, details) {
  const [name, cls] = KINDS[kind];
  const rule = kind === 'pepite' ? pepiteRule() : KINDS[kind][2];
  return h(
    'article',
    { class: `bet ${cls}${details ? '' : ' is-empty'}` },
    h('div', { class: 'bet-head' }, h('h2', { class: 'kind' }, name), when ? h('span', { class: 'bet-when' }, when) : null),
    body,
    more(details ? 'Comprendre ce pari' : 'La règle', note(details ? h('b', null, 'La règle. ') : null, rule), details),
  );
}

function singleSlip(kind, pick, emptyText, extra) {
  if (!pick) return slip(kind, null, h('p', { class: 'bet-none' }, emptyText), null);
  const c = pick.calibration;
  return slip(
    kind,
    `${pick.league} · ${fmt.time(pick.kickoffUtc)}`,
    [
      betTitle(pick),
      keyFigures(pick.p, pick.odd),
      h(
        'ul',
        { class: 'facts' },
        returnFact(pick),
        c ? h('li', null, 'Dans les tests : ', h('b', null, fmt.pct(c.hitRate, 1)), ` sur ${fmt.int(c.n)} cas`) : null,
        extra?.fact ? h('li', null, extra.fact(pick)) : null,
      ),
      bestPriceLine(pick),
      contextLines(pick),
      keptLine(pick),
    ],
    [calibrationNote(pick), agreementNote(pick), cautionNote(pick), valueNote(pick), extra?.more ? extra.more(pick) : null, uncheckedNote(pick), readingNote([pick])],
  );
}

function comboSlip(pick, emptyText) {
  if (!pick) return slip('combine', null, h('p', { class: 'bet-none' }, emptyText), null);
  return slip(
    'combine',
    `${pick.legs.length} sélections`,
    [
      h(
        'ol',
        { class: 'legs' },
        pick.legs.map((l) => h('li', null, h('span', { class: 'leg-sel' }, l.label), oddChip(l.odd), h('span', { class: 'leg-meta' }, h('a', { href: matchHash(l.matchId) }, l.matchLabel), ` · ${fmt.time(l.kickoffUtc)} · ${fmt.p(l.p)}`), l.bestPrice?.isBest || contextLines(l).length ? h('span', { class: 'leg-more' }, bestPriceLine(l), contextLines(l)) : null)),
      ),
      keyFigures(pick.p, pick.odd, 'Cote du combiné Winamax'),
      h('ul', { class: 'facts' }, returnFact(pick)),
      keptLine(pick),
    ],
    [
      note('La probabilité est le produit de celles des sélections, chacune comptée à la plus basse de nos estimations. La marge du bookmaker se cumule à chaque sélection ajoutée : un combiné vaut presque toujours moins qu’un pari simple.'),
      pick.legs.filter((l) => l.cautionText).map((l) => note(h('b', null, `${l.label}. `), l.cautionText)),
      valueNote(pick),
      pick.legs.map(uncheckedNote),
      readingNote(pick.legs),
    ],
  );
}

/** Long odds, for fun: the probability and the average loss are shown as plainly as the price. */
function pepiteSlip(pick, emptyText) {
  if (!pick) return slip('pepite', null, h('p', { class: 'bet-none' }, emptyText), null);
  const fair = pick.fairOdd >= 10 ? fmt.num(pick.fairOdd, 1) : fmt.odd(pick.fairOdd);
  const words = returnWords(pick.expectedReturn ?? pick.evPrudent ?? pick.ev);
  const margin = pick.overround;
  return slip(
    'pepite',
    `${pick.league} · ${fmt.time(pick.kickoffUtc)}`,
    [
      betTitle(pick),
      keyFigures(pick.p, pick.odd),
      h(
        'ul',
        { class: 'facts' },
        pick.returnText ? returnFact(pick) : h('li', { class: 'fact-wide' }, `${words.charAt(0).toUpperCase()}${words.slice(1)}.`),
        h('li', null, 'Cote juste : ', h('b', null, fair)),
        h('li', null, 'Pour le plaisir'),
      ),
      bestPriceLine(pick),
      contextLines(pick),
      keptLine(pick),
    ],
    [
      calibrationNote(pick),
      pick.pModel == null ? null : note('Pour comparer : ', besideModel(pick, pick.pReference ?? pick.p)),
      margin ? note(`Marge de Winamax sur ce type de pari : ${fmt.pct(margin.mean - 1)} ajoutés aux cotes justes, toutes issues réunies (moyenne de ${fmt.int(margin.pages)} matchs).`) : null,
      cautionNote(pick),
      pick.note ? note(pick.note) : null,
      uncheckedNote(pick),
      readingNote([pick]),
    ],
  );
}

function slips(day) {
  const p = day.picks;
  const failed = failedDay(day);
  const why = (text) => failed ?? text;
  return h(
    'div',
    { class: 'bets' },
    singleSlip('confiance', p.confiance, why('Aucune sélection fiable à 60 % ou plus n’est cotée au moins 1,30 ce jour-là. Mieux vaut ne rien forcer.')),
    comboSlip(p.combine, why('Aucun combiné possible ce jour-là : pas assez de sélections à 60 % ou plus.')),
    singleSlip('fun', p.fun, why('Aucune grosse cote ne remplit les critères ce jour-là.'), {
      fact: (pick) => `Perd environ ${Math.round(10 * (1 - pick.p))} fois sur 10`,
      more: (pick) =>
        pick.runnersUp?.length && !p.more?.fun // the list « Funs » says it better
          ? [note(h('b', null, 'Autres grosses cotes du jour.')), h('ul', { class: 'plain' }, pick.runnersUp.slice(0, 3).map((r) => h('li', null, h('a', { href: matchHash(r.matchId) }, r.label), ` · ${r.matchLabel} · cote ${fmt.odd(r.odd)} · ${fmt.p(r.p)}`)))]
          : null,
    }),
    pepiteSlip(p.pepite, why(p.pepiteReason ?? 'Pas de pépite dans cette analyse.')),
  );
}

/** One quiet line that unfolds: the matches set aside because of what surrounds them, with the reason. */
function excludedLine(day) {
  const list = day.picks.excluded ?? [];
  if (!list.length) return null;
  const s = list.length > 1 ? 's' : '';
  return h('details', { class: 'slim' }, h('summary', null, `${list.length} match${s} écarté${s} des sélections`), h('ul', null, list.map((x) => h('li', null, h('a', { href: matchHash(x.matchId) }, x.matchLabel), ` : ${(x.reasons ?? []).join(', ') || 'raison non précisée'}`))));
}

/** What changed for this day over the last 24 hours, newest first. */
function changesLine(day) {
  const list = store.alerts.filter((a) => a.day === day.day && a.text && Date.now() - Date.parse(a.at) < DAY_MS).sort((a, b) => (a.at < b.at ? 1 : -1));
  if (!list.length) return null;
  const s = list.length > 1 ? 's' : '';
  return h('details', { class: 'slim', id: 'changes' }, h('summary', null, `${list.length} changement${s} depuis 24 h`), h('ul', null, list.map((a) => h('li', null, h('span', { class: 'muted' }, `${fmt.stamp(a.at)} · `), a.text))));
}

function incompleteLine() {
  const run = store.site.run;
  if (run?.complete !== false) return null;
  const reasons = (run.reasons ?? []).filter(Boolean).map((r) => r.replace(/\.$/, '')).join(' ; '); // a reason may hold commas
  return h('p', { class: 'slim is-warn' }, `Analyse incomplète${reasons ? ` : ${reasons}` : ''}.`);
}

function marginNotice(list) {
  const margins = list.map((m) => m.winamax?.margin1x2).filter((x) => x != null);
  if (!margins.length) return null;
  const avg = margins.reduce((s, x) => s + x, 0) / margins.length;
  const ratios = list.flatMap((m) => (m.winamax?.x12 && m.reference?.x12Avg ? ['h', 'd', 'a'].map((k) => m.winamax.x12[k] / m.reference.x12Avg[k]) : []));
  const below = ratios.length ? 1 - ratios.reduce((s, x) => s + x, 0) / ratios.length : null;
  const priced = list.flatMap((m) => m.selections.filter((s) => s.odd != null));
  const positive = priced.filter((s) => (s.evPrudent ?? s.ev) > 0.001).length;
  return h(
    'p',
    { class: 'info' },
    h('b', null, `Marge moyenne de Winamax sur le 1N2 ce jour-là : ${fmt.pct(avg, 1)}. `),
    below != null && below > 0 ? `Ses cotes 1N2 sont en moyenne ${fmt.pct(below, 1)} sous la moyenne des autres bookmakers. ` : '',
    `Sur ${fmt.int(priced.length)} cotes relevées, ${positive === 0 ? 'aucune n’est' : positive === 1 ? 'une seule est' : `${fmt.int(positive)} sont`} au-dessus de la cote juste.`,
  );
}

const RANKS = [
  ['prob', 'Les plus probables', 'mostProbable', 'Cote d’au moins 1,20, classées par indice de confiance.', 'Aucune sélection ce jour-là.'],
  ['value', 'Les meilleures valeurs', 'bestValue', 'Mêmes marchés, probabilité d’au moins 25 %, valeur de plus de +1 %.', 'Aucune de ces sélections n’a une valeur supérieure à +1 % parmi les matchs retenus ce jour-là. C’est la situation normale : la marge du bookmaker est incluse dans chaque cote.'],
];

/** With the lists under the tickets, « Les plus probables » would repeat « Confiances »: only the prices above our fair odd remain. */
function rankings(day) {
  const alone = Boolean(day.picks.more?.confiance);
  const cur = alone ? RANKS[1] : RANKS.find((r) => r[0] === ui.rank) ?? RANKS[0];
  const rows = (day.picks[cur[2]] ?? []).slice(0, 8);
  return h(
    'section',
    { class: 'section' },
    h('h2', null, alone ? cur[1] : 'Classements du jour'),
    alone ? null : h('div', { class: 'switch', role: 'group', 'aria-label': 'Classement affiché' }, RANKS.map(([k, title]) => h('button', { type: 'button', id: `rank-${k}`, 'aria-pressed': String(k === cur[0]), onclick: () => ((ui.rank = k), rerender()) }, title))),
    h('p', { class: 'lead' }, alone ? 'Mêmes marchés que les confiances, cote d’au moins 1,20 et probabilité d’au moins 25 %, valeur de plus de +1 %.' : cur[3]),
    rows.length
      ? h(
          'div',
          { class: 'card rows' },
          rows.map((s) => h('a', { class: 'row', href: matchHash(s.matchId) }, h('span', { class: 'row-main' }, h('b', null, s.label), h('span', { class: 'row-match' }, s.matchLabel)), h('span', { class: 'row-p' }, fmt.p(s.p), h('small', null, evBadge(s.ev, 1, s.evPrudent))), oddChip(s.odd))),
        )
      : h('p', { class: 'card empty' }, failedDay(day) ?? cur[4]),
    note('Uniquement des sélections dont la probabilité est confirmée par les tests sur les saisons passées : résultat, double chance, nombre de buts, buts par équipe, les deux équipes marquent, et handicap pour l’équipe qui reçoit des buts d’avance. Probabilité et valeur : la plus basse de nos estimations.'),
  );
}

/**
 * The day the visitor is looking at, shared by the two pages: the one he chose, else today in Paris when it has a match. The
 * default is not kept as a choice: a page left open overnight moves on to the new day.
 */
function currentDay() {
  const { site, matches } = store;
  const today = parisDay();
  const day = site.days.find((d) => d.day === ui.day) ?? site.days.find((d) => d.day === today && d.matches > 0) ?? site.days.find((d) => d.matches > 0) ?? site.days[0];
  return { day, list: matches.filter((m) => m.day === day.day) };
}

/** « Aujourd’hui » and « Demain » are those of the reader, never those of the analysis: it may be from the day before. */
function daysBar(shown) {
  const names = { [parisDay()]: 'Aujourd’hui', [parisDay(1)]: 'Demain' };
  return h(
    'div',
    { class: 'days', role: 'group', 'aria-label': 'Choisir le jour' },
    store.site.days.map((d) =>
      h(
        'button',
        { class: `day${d === shown ? ' is-active' : ''}`, type: 'button', id: `day-${d.day}`, 'aria-pressed': String(d === shown), onclick: () => ((ui.day = d.day), rerender()) },
        h('span', { class: 'day-name' }, names[d.day] ?? fmt.dayShort(d.day)),
        h('span', { class: 'day-count' }, d.matches === 0 ? 'aucun match' : `${d.matches} match${d.matches > 1 ? 's' : ''}`),
      ),
    ),
  );
}

const isMain = (m) => !m.cup && !m.extra;
/** Something can be shown for this match: everything, or only its three outcomes (cup without a price for the goals, niche league). */
const hasForecast = (m) => Boolean(m.probabilities?.final);
const plural = (n, one, many) => `${fmt.int(n)} ${n > 1 ? many : one}`;

function dayLede(day, list) {
  const main = list.filter((m) => isMain(m) && m.analysed);
  const aside = list.filter((m) => !isMain(m) && hasForecast(m)).length;
  const missing = list.length - main.length - aside;
  const leagues = new Set(main.map((m) => m.league)).size;
  const wm = store.site.sources?.winamax;
  // Match pages are kept up to three hours: the oldest reading of the day is the honest figure.
  const read = list.map((m) => m.oddsFetchedAt).filter(Boolean).sort()[0] ?? wm?.fetchedAt;
  const parts = [
    main.length ? `${plural(main.length, 'match analysé', 'matchs analysés')} dans ${plural(leagues, 'championnat', 'championnats')}` : null,
    aside ? `${plural(aside, 'match', 'matchs')} de coupe ou de championnat secondaire, pour information` : null,
    missing ? plural(missing, 'match non analysé', 'matchs non analysés') : null,
  ].filter(Boolean);
  return h('p', { class: 'lede' }, list.length === 0 ? 'Aucun match des compétitions suivies ce jour-là.' : parts.join(', '), read ? ` · cotes Winamax relevées à partir du ${fmt.stamp(read)}${wm?.stale ? ' (cache)' : ''}` : '');
}

function warnings() {
  const w = store.site.warnings;
  if (!w?.length) return null;
  return h('details', { class: 'notice', open: w.length <= 2 }, h('summary', null, `${w.length} avertissement${w.length > 1 ? 's' : ''} sur les données`), h('ul', null, w.map((x) => h('li', null, x))));
}

export function renderHome() {
  const { day, list } = currentDay();
  return h(
    'div',
    { class: 'page' },
    daysBar(day),
    h('section', { class: 'page-head' }, h('h1', null, fmt.day(day.day)), dayLede(day, list)),
    incompleteLine(),
    changesLine(day),
    warnings(),
    slips(day),
    dayLists(day, failedDay(day)),
    playersLink(),
    excludedLine(day),
    marginNotice(list.filter(isMain)),
    day.matches ? h('a', { class: 'cta', href: '#matchs' }, `Voir ${day.matches > 1 ? `les ${day.matches} matchs` : 'le match'} de ce jour`) : null,
    rankings(day),
  );
}

/** Flags already told by the heading the match is under, or by its mark. */
const TOLD = / : hors sélections du jour$|^nombre de buts non coté/;

/** Why this match deserves a look before betting: set aside from the selections, or something was reported about it. */
function mark(m) {
  if (m.blocks?.context?.excludeFromPicks) return h('span', { class: 'flag' }, 'écarté des sélections');
  return contextItems(m).length || m.extra?.integrity ? h('span', { class: 'flag is-info' }, 'à lire avant de parier') : null;
}

function fixture(m) {
  const flags = [mark(m), m.flags.filter((f) => !TOLD.test(f)).map((f) => h('span', { class: 'flag' }, f))];
  const top = (end) => h('span', { class: 'mrow-top' }, h('span', { class: 'mrow-time' }, m.time), h('span', { class: 'mrow-teams' }, h('span', null, m.home), h('span', null, m.away)), end);
  if (!hasForecast(m)) return h('div', { class: 'mrow is-off' }, top(null), h('span', { class: 'mrow-scen' }, 'Non analysé ', flags));
  const sc = m.scenario;
  const over = m.probabilities.final.over25;
  const told = sc?.score
    ? h('span', { class: 'scen' }, sc.goals ? h('span', null, `${sc.goals.label} ${fmt.p(sc.goals.pCond)}`) : null, h('span', null, sc.goals ? h('span', { class: 'scen-sep' }, ' · ') : null, 'score le plus probable ', h('span', { class: 'nowrap' }, fmt.score(sc.score.score))))
    : over != null ? `Plus de 2,5 buts ${fmt.p(over)}` : 'Résultat seulement';
  return h('a', { class: 'mrow', href: matchHash(m.id) }, top(h('span', { class: 'chev', 'aria-hidden': 'true' })), x12Cells(m.probabilities.final, m.winamax?.x12), h('span', { class: 'mrow-scen' }, flags, told));
}

/** The matches of a list under the name of their competition, in the order of the first kick-off. */
function leagueCards(list, level = 'h2') {
  const groups = new Map();
  for (const m of list) {
    if (!groups.has(m.league)) groups.set(m.league, { name: m.leagueName, country: m.country, list: [] });
    groups.get(m.league).list.push(m);
  }
  return [...groups.values()].map((g) => h('section', { class: 'league' }, h(level, { class: 'league-name' }, g.name, h('small', null, g.country)), h('div', { class: 'card' }, g.list.map(fixture))));
}

/** The sentences common to the notes of several matches: what is true of the whole group. */
function commonNote(notes) {
  const all = notes.map((n) => (n ?? '').split(/(?<=\.) /));
  return (all[0] ?? []).filter((s) => all.every((x) => x.includes(s))).join(' ');
}

const group = (title, list, why) => (list.length ? h('section', { class: 'group' }, h('h2', null, title), note(why), leagueCards(list, 'h3')) : null);

export function renderMatches() {
  const { day, list } = currentDay();
  const cups = list.filter((m) => m.cup);
  const extras = list.filter((m) => m.extra);
  return h(
    'div',
    { class: 'page' },
    daysBar(day),
    h('section', { class: 'page-head' }, h('p', { class: 'eyebrow' }, 'Matchs'), h('h1', null, fmt.day(day.day)), dayLede(day, list), h('a', { class: 'textlink', href: '#cotes' }, 'Où parier : comparer les sites ›')),
    note('Pour chaque match : la probabilité de chaque résultat, la cote Winamax en dessous, et le scénario le plus probable. Touchez un match pour voir tous ses paris.'),
    list.length ? leagueCards(list.filter(isMain)) : h('p', { class: 'card empty' }, 'Aucun match des compétitions suivies ce jour-là.'),
    group('Coupes', cups, `Hors des sélections du jour et du bilan. ${commonNote(cups.map((m) => m.cup.note))}`),
    group('Autres championnats — pour information', extras, commonNote(extras.map((m) => m.extra.note))),
  );
}
