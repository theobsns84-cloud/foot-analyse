// Match sheet: the three outcomes, the most likely scenario, then everything else in sections opened on demand.

import { store, ui, rerender, FAMILY_ORDER, familyName } from './data.js';
import { h, fmt, meter, note, evBadge, oddChip, fold, bindTip, outLink, table, td, tdr } from './util.js';
import { contextFold, countsFold, longFold } from './matchfolds.js';
import { booksFold } from './books.js';
import { playersFold } from './players.js';
import { fallbackWeights, sharesText, sourceWeights } from './parameters.js';

function scoreGrid(m) {
  const grid = m.scoreGrid;
  const max = Math.max(...grid.flat());
  const covered = grid.flat().reduce((s, x) => s + x, 0);
  const n = grid.length;
  const cells = [h('div', { class: 'sg-corner', 'aria-hidden': 'true' })];
  for (let a = 0; a < n; a++) cells.push(h('div', { class: 'sg-head', role: 'columnheader' }, a));
  for (let hg = 0; hg < n; hg++) {
    cells.push(h('div', { class: 'sg-head', role: 'rowheader' }, hg));
    for (let a = 0; a < n; a++) {
      const p = grid[hg][a];
      const q = Math.round((6 * p) / max);
      const cell = h('div', { class: `sg-cell q${q}${p === max ? ' is-top' : ''}`, role: 'cell', tabindex: 0, 'aria-label': `${m.home} ${hg}, ${m.away} ${a} : ${fmt.pct(p, 1)}` }, p >= 0.005 ? fmt.num(100 * p, 0) : '');
      bindTip(cell, () => [h('b', null, `${m.home} ${hg} - ${a} ${m.away}`), `Probabilité ${fmt.pct(p, 1)}${p > 0 ? ` · cote juste ${fmt.odd(1 / p)}` : ''}`]);
      cells.push(cell);
    }
  }
  return h(
    'div',
    null,
    h('div', { class: 'sg-axis' }, `Buts de ${m.away} →`),
    h('div', { class: 'sg-wrap' }, h('div', { class: 'sg-side' }, `Buts de ${m.home} ↓`), h('div', { class: 'sg', role: 'table', 'aria-label': 'Probabilité de chaque score, en pour cent', style: `grid-template-columns: 26px repeat(${n}, minmax(0, 1fr))` }, cells)),
    h('p', { class: 'note' }, `Probabilités en %. Plus la case est foncée, plus le score est probable. Scores hors grille (6 buts ou plus pour une équipe) : ${fmt.pct(Math.max(0, 1 - covered), 1)}.`),
  );
}

function goalTotals(m) {
  const t = m.goalTotals;
  const max = Math.max(...t);
  const name = (i) => (i === t.length - 1 ? `${i} et +` : i === 0 ? '0 but' : i === 1 ? '1 but' : `${i} buts`);
  return h('div', { class: 'bars' }, t.map((p, i) => [h('span', null, name(i)), meter(p / max, `${name(i)} : ${fmt.pct(p, 1)}`), h('span', { class: 'r' }, fmt.pct(p, 1))]));
}

function formChips(form) {
  if (!form) return h('span', { class: 'muted' }, '–');
  return h('span', { class: 'form', 'aria-label': `Forme : ${form.split('').join(' ')}` }, form.split('').map((r) => h('span', { class: r }, r)));
}

/** `facts`: the same club in the context block, whose days of rest also count the matches without a result yet. */
function teamContext(name, c, facts) {
  if (!c) return h('dl', { class: 'kv' }, h('dt', null, name), h('dd', null, h('small', null, 'pas encore de match cette saison')));
  const rest = facts?.restDays ?? c.restDays;
  return h(
    'dl',
    { class: 'kv' },
    h('dt', null, 'Classement'),
    h('dd', null, `${c.rank}ᵉ sur ${c.teams} `, h('small', null, `· ${c.points} pts en ${c.played} matchs`)),
    h('dt', null, 'Buts'),
    h('dd', null, `${c.goalsFor} marqués, ${c.goalsAgainst} encaissés`),
    h('dt', null, 'Forme'),
    h('dd', null, formChips(c.form), h('small', null, ' du plus ancien au plus récent')),
    h('dt', null, 'Derniers matchs'),
    h('dd', null, h('small', null, c.last5.map((r) => `${r.home ? 'dom.' : 'ext.'} ${r.vs} ${r.score}`).join(' · '))),
    h('dt', null, 'Repos'),
    h('dd', null, rest == null ? '–' : `${rest} jour${rest > 1 ? 's' : ''}`),
  );
}

function sourcesTable(m) {
  const p = m.probabilities;
  const row = (name, v, key = false) => (v ? h('tr', { class: key ? 'is-key' : null }, td(name), tdr(fmt.pct(v.h, 1)), tdr(fmt.pct(v.d, 1)), tdr(fmt.pct(v.a, 1)), tdr(fmt.pct(v.over25, 1)), tdr(fmt.pct(v.btts, 1))) : null);
  return table(['Source', { r: '1' }, { r: 'N' }, { r: '2' }, { r: '+2,5 buts' }, { r: 'Les 2 marquent' }], [
    row('Probabilité retenue', p.final, true),
    row('Modèle statistique (buts, tirs, xG)', p.model),
    row('Classement Elo', p.elo),
    row(`Marché (${p.market?.source ?? '–'})`, p.market),
    row('ClubElo (contrôle, non utilisé)', m.clubElo),
  ]);
}

/** Observed frequencies are measured by slices of 5 points: under 5 % the slice is far wider than the probability it would be compared with. */
const observed = (s) => (s.calibration?.lo > 0 ? `${fmt.p(s.calibration.hitRate)} sur ${fmt.int(s.calibration.n)}` : '–');

function marketsTable(m) {
  const families = FAMILY_ORDER.filter((f) => m.selections.some((s) => s.family === f));
  const chosen = families.includes(ui.marketFamily) ? ui.marketFamily : 'all'; // the choice made on another match may not exist here
  let rows = m.selections.filter((s) => (chosen === 'all' || s.family === chosen) && (!ui.pricedOnly || s.odd !== null));
  const famIdx = (s) => FAMILY_ORDER.indexOf(s.family);
  if (ui.marketSort === 'p') rows = [...rows].sort((a, b) => b.pCond - a.pCond);
  else if (ui.marketSort === 'ev') {
    // An unconfirmed value (shown ≈) is ranked on its cautious figure, below the confirmed ones; same test as evBadge.
    const val = (s) => (s.ev == null ? -9 : s.ev > 0.001 && s.evPrudent != null && s.evPrudent <= 0.001 ? s.evPrudent : s.ev);
    rows = [...rows].sort((a, b) => val(b) - val(a));
  }
  else rows = [...rows].sort((a, b) => famIdx(a) - famIdx(b) || b.pCond - a.pCond);
  const select = (id, label, value, options, set) =>
    h('label', { for: id }, `${label} `, h('select', { id, onchange: (e) => (set(e.target.value), rerender()) }, options.map(([v, t]) => h('option', { value: v, selected: v === value }, t))));
  return [
    note('Cote juste = 1 ÷ probabilité. ', m.selections.some((s) => s.calibration) ? ['La colonne « Historique » donne la fréquence réellement observée dans les tests pour des sélections du même type annoncées dans la même tranche de 5 points (de 60 à 65 %, par exemple). Sous 5 %, elle reste vide : la tranche serait trop large pour comparer. ', store.site?.evidence?.calibration?.note] : 'La colonne « Historique » reste vide : aucune fiabilité n’a été mesurée pour ce match.'),
    h(
      'div',
      { class: 'toolbar' },
      select('f-market', 'Marché', chosen, [['all', 'Tous'], ...families.map((f) => [f, familyName(f)])], (v) => (ui.marketFamily = v)),
      select('f-sort', 'Tri', ui.marketSort, [['market', 'par marché'], ['p', 'par probabilité'], ['ev', 'par valeur']], (v) => (ui.marketSort = v)),
      h('label', { for: 'f-priced' }, h('input', { id: 'f-priced', type: 'checkbox', checked: ui.pricedOnly, onchange: (e) => ((ui.pricedOnly = e.target.checked), rerender()) }), ' cotées par Winamax seulement'),
      h('span', { class: 'muted' }, `${rows.length} sélections`),
    ),
    h(
      'div',
      { class: 'table-wrap' },
      table(
        [{ t: 'Marché', cls: 'market' }, 'Sélection', { r: 'Proba' }, { r: 'Cote juste' }, { r: 'Winamax' }, { r: 'Valeur' }, { r: 'Historique' }],
        rows.map((s) =>
          h(
            'tr',
            null,
            // On a phone, the market is written over the bet instead of in its own column (styles.css): one of the two is shown.
            td(s.market, 'market muted'),
            td([h('small', { class: 'market-over' }, s.market), s.label, s.push > 0 ? h('small', { class: 'muted' }, ` · remboursement dans ${fmt.pct(s.push)} des cas`) : null]),
            tdr(fmt.p(s.pCond, 1)),
            tdr(fmt.odd(s.fairOdd)),
            tdr(fmt.odd(s.odd)),
            tdr(evBadge(s.ev, 1, s.evPrudent)),
            tdr(observed(s), 'muted'),
          ),
        ),
      ),
    ),
  ];
}

/** A niche league may have its goals priced with a model of the goals, although its result comes from the prices alone. */
const modelledGoals = (m) => Object.values(m.extra?.goals ?? {}).some((p) => p != null);
const withoutMarket = (m) => m.views?.headline === 'model' || !m.probabilities.market;

/** Where the headline probabilities come from and when the prices were read: one sentence. The full reason is in the last section. */
function originNote(m) {
  if (m.cup) return note(m.cup.note);
  if (m.extra) {
    const at = m.extra.average?.readAt;
    return note(at ? `Probabilités ${modelledGoals(m) ? 'du résultat ' : ''}tirées de la moyenne de plusieurs bookmakers, lue le ${fmt.stamp(at)}, sans leur marge. ` : null, m.extra.note);
  }
  const from = m.views?.labels?.[m.views.headline] ?? m.probabilities.market?.source;
  const read = m.oddsFetchedAt && !/relevée/.test(from ?? '') ? ` ; cotes Winamax relevées le ${fmt.stamp(m.oddsFetchedAt)}` : '';
  if (withoutMarket(m) || !from) return note(`Probabilités calculées sans cote de marché, par le modèle statistique${m.probabilities.elo ? ' et le classement Elo' : ' seul'}${read}.`);
  return note(`Probabilités calculées avec ${from.replace(/^Winamax seul$/, 'les seules cotes Winamax').replace(/^moyenne/, 'la moyenne')}${read}.${m.views?.headline === 'fresh' && m.views.labels?.freshGoals ? ' Cette cote récente ne porte que sur le résultat, pas sur les buts.' : ''}`);
}

/** The likeliest outcomes. The engine gives them when it knows the goals; otherwise the best of the few selections of the match. */
function likely(m) {
  if (m.scenario) return m.scenario;
  const best = (family) => m.selections.filter((s) => s.family === family).sort((a, b) => b.pCond - a.pCond)[0] ?? null;
  return { result: best('1X2'), doubleChance: best('DC'), goals: best('OU'), btts: best('BTTS'), score: null };
}

/** What the final probability of this match really rests on, from the learned weights. Without them, nothing is said about weights. */
function weightsText(m) {
  if (modelledGoals(m)) return 'Le résultat vient des cotes seules. Les buts combinent ces cotes et un modèle statistique : aucune cote sur les buts n’est utilisée.';
  if (m.cup || m.extra) return 'La probabilité retenue vient des cotes seules. Elle n’est pas comparée à un modèle statistique.';
  const { market, elo } = m.probabilities;
  if (withoutMarket(m)) {
    if (!elo) return 'Sans cote de marché, la probabilité vient du modèle statistique seul.';
    const f = fallbackWeights();
    return f && `Sans cote de marché, la probabilité du résultat vient du modèle statistique (${fmt.pct(f.model)}) et de l’Elo (${fmt.pct(f.elo)}), celle des buts du modèle seul.`;
  }
  const fresh = m.views?.headline === 'fresh';
  const w = sourceWeights({ fresh, freshGoals: fresh && Boolean(m.fresh?.over25) });
  if (!w) return null;
  const goals = market.over25 == null ? null : w.goals;
  const modelGoals = market.over25 == null ? ' Sans cote sur les buts, celle du « plus de 2,5 buts » vient du modèle statistique.' : '';
  if (w.marketAlone) {
    const prices = m.views?.headline === 'winamax' ? 'des seules cotes Winamax' : 'des cotes du marché';
    return `La probabilité du résultat${goals ? ' et du « plus de 2,5 buts »' : ''} vient ${prices}, légèrement corrigées d’après les saisons passées.${modelGoals} Les autres paris en sont déduits par une formule de buts. Le modèle statistique et l’Elo servent de contrôle, et de secours quand il n’y a pas de cote.`;
  }
  return `La probabilité du résultat pondère les sources selon leur justesse mesurée sur les saisons passées : ${sharesText(w.result)}.${goals ? ` Pour le « plus de 2,5 buts » : ${sharesText(goals)}.` : modelGoals}`;
}

function sourcesFold(m) {
  const compared = !m.cup && !m.extra && !withoutMarket(m);
  const text = weightsText(m);
  return fold('m-sources', 'D’où vient la probabilité', [
    m.views?.reason ? h('p', { class: 'info' }, m.views.reason) : null,
    h('div', { class: 'table-wrap' }, sourcesTable(m)),
    m.clubEloNote ? note(m.clubEloNote) : null,
    text ? note(text) : null,
    compared ? note('Un écart important entre le modèle et le marché invite à la prudence.') : null,
  ]);
}

function teamsFold(m) {
  const facts = m.blocks?.facts;
  const side = (name, c, f) => h('div', null, h('h3', null, name), teamContext(name, c, f));
  // The results file could not be refreshed: the engine puts the date where the figures stop first among the labels.
  const old = facts?.stale ? facts.labels?.[0] ?? 'Résultats non rafraîchis : le classement et le repos peuvent être dépassés' : null;
  return fold('m-teams', 'Forme et classement', [old ? h('p', { class: 'notice' }, `${old}.`) : null, h('div', { class: 'two' }, side(m.home, m.context?.home, facts?.home), side(m.away, m.context?.away, facts?.away))]);
}

function matchHead(m) {
  return h(
    'section',
    { class: 'match-head' },
    h('p', { class: 'eyebrow' }, `${m.leagueName} · ${fmt.day(m.day)} · ${m.time}`),
    h('h1', null, m.home, h('span', { class: 'vs' }, ' – '), m.away),
    m.flags.length ? h('p', { class: 'flags' }, m.flags.map((f) => h('span', { class: 'flag' }, f))) : null,
  );
}

const winamaxLink = (m) => (m.winamaxUrl ? outLink(m.winamaxUrl, 'Voir ce match sur Winamax') : null);

export function renderMatch(id) {
  const m = store.byId.get(`wm-${id}`);
  const back = h('a', { class: 'back', href: '#matchs' }, '← Matchs');
  if (!m) return h('div', { class: 'page' }, back, h('div', { class: 'card pad' }, h('p', null, 'Ce match ne fait pas partie de l’analyse en cours. Il est peut-être déjà joué, ou n’est pas dans les compétitions suivies.')));
  if (!m.probabilities?.final) return h('div', { class: 'page' }, back, matchHead(m), h('p', { class: 'card empty' }, 'Aucune probabilité pour ce match : pas de cote exploitable, ou pas assez de données.'), note(winamaxLink(m)));
  const sc = likely(m);
  const p = m.probabilities.final;
  const x = m.winamax?.x12;
  const outcomes = [['h', '1', m.home], ['d', 'N', 'Match nul'], ['a', '2', m.away]];
  const fav = outcomes.reduce((best, [k]) => (p[k] > p[best] ? k : best), 'h');
  const line = (k, s, prob) => (s ? h('div', { class: 'lk' }, h('span', { class: 'lk-k' }, k), h('span', { class: 'lk-v' }, s.label), h('span', { class: 'lk-p' }, fmt.p(prob ?? s.pCond ?? s.p)), oddChip(s.odd || null)) : null);
  const priced = m.selections.filter((s) => s.odd !== null).length;
  const goals = m.expectedGoals;
  return h(
    'div',
    { class: 'page' },
    back,
    matchHead(m),
    h(
      'div',
      { class: 'outcomes' },
      outcomes.map(([k, short, name]) => h('div', { class: `oc${k === fav ? ' is-fav' : ''}` }, h('span', { class: 'oc-k' }, h('b', null, short), ` ${name}`), h('span', { class: 'oc-p' }, fmt.p(p[k], 0)), h('span', { class: 'oc-o' }, x ? ['cote ', h('b', null, fmt.odd(x[k]))] : 'pas de cote'))),
    ),
    originNote(m),
    m.cup?.settlement ? note(m.cup.settlement) : null,
    h(
      'section',
      { class: 'section' },
      h('h2', null, 'Le plus probable'),
      h('div', { class: 'card likely' }, line('Résultat', sc.result), line('Double chance', sc.doubleChance), line('Buts', sc.goals), line('Les 2 équipes marquent', sc.btts), sc.score ? line('Score exact', { label: fmt.score(sc.score.score) }, sc.score.p) : null),
      note(goals ? `Buts attendus : ${m.home} ${fmt.num(goals.home)} · ${m.away} ${fmt.num(goals.away)}. ` : null, 'Le pourcentage est la probabilité, le chiffre à sa droite la cote Winamax.'),
    ),
    h(
      'div',
      { class: 'folds' },
      contextFold(m),
      playersFold(m),
      booksFold(m),
      countsFold(m),
      longFold(m),
      fold('m-markets', 'Tous les paris', marketsTable(m), { hint: `${fmt.int(priced)} cotés par Winamax` }),
      m.scoreGrid ? fold('m-grid', 'Grille des scores', scoreGrid(m)) : null,
      m.goalTotals ? fold('m-goals', 'Nombre total de buts', goalTotals(m)) : null,
      m.cup || m.extra ? null : teamsFold(m),
      sourcesFold(m),
    ),
    m.scoreGrid && m.goalTotals ? null : note('Pas de grille des scores : le nombre de buts attendus de ce match n’est pas connu.'),
    h(
      'p',
      { class: 'note end' },
      winamaxLink(m),
      m.oddsFetchedAt ? ` · cotes relevées le ${fmt.stamp(m.oddsFetchedAt)}` : '',
      m.winamax?.margin1x2 != null ? ` · marge Winamax sur le 1N2 : ${fmt.pct(m.winamax.margin1x2, 1)}` : '',
      '. Les cotes bougent : vérifiez-les sur Winamax.',
    ),
  );
}
