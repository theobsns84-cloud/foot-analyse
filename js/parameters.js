// Reliability page, the parts that answer « is every parameter taken into account? »: the table of the parameters,
// the championships one by one, and what the latest tests concluded.

import { store, familyName, longRange } from './data.js';
import { h, fmt, fold, more, note, table, td, tdr } from './util.js';

export const LEAGUE_NAMES = {
  E0: 'Premier League', E1: 'Championship', F1: 'Ligue 1', F2: 'Ligue 2', D1: 'Bundesliga', D2: '2. Bundesliga', SP1: 'Liga', SP2: 'Liga 2',
  I1: 'Serie A', I2: 'Serie B', N1: 'Eredivisie', B1: 'Belgique', P1: 'Portugal', T1: 'Turquie', G1: 'Grèce', SC0: 'Écosse',
};

// ---------- what each source weighs in the final probability -------------------------------
// The weights are learned by the backtest and may change with it: no sentence of the site states them without reading them here.

/** Under this share of the total a source weighs nothing that can be seen (the learning leaves tiny residues). */
const NEGLIGIBLE = 0.01;

/** Weights in the order [model, elo, market prices…] (or [model, market prices…]) -> share of each source, null when they are not usable. */
function shares(weights, withElo) {
  if (!Array.isArray(weights) || !weights.every(Number.isFinite)) return null;
  const total = weights.reduce((s, x) => s + x, 0);
  if (!(total > 0)) return null;
  const model = weights[0] / total;
  const elo = withElo ? weights[1] / total : null;
  return { model, elo, market: 1 - model - (elo ?? 0) };
}
const alone = (s) => s.model < NEGLIGIBLE && (s.elo ?? 0) < NEGLIGIBLE;

/**
 * Share of each source for the result and for the goals, null when the backtest does not give it.
 * `fresh`, `freshGoals`: the same with a price read just before the match. `marketAlone`: neither the model nor Elo weighs anything.
 */
export function sourceWeights({ fresh = false, freshGoals = false } = {}) {
  const w = store.backtest?.liveWeights;
  const result = shares(fresh ? w?.x12?.withBook : w?.x12?.full, true);
  if (!result) return null;
  const goals = shares(freshGoals ? w.ouWithBook : w.ou, false);
  return { result, goals, marketAlone: alone(result) && (!goals || alone(goals)) };
}

/** Share of the model and of Elo when a match has no market price. */
export function fallbackWeights() {
  const w = store.backtest?.liveWeights?.x12?.noMarket;
  const s = Array.isArray(w) && w.length === 2 ? shares(w, true) : null;
  return s && { model: s.model, elo: s.elo };
}

/** « marché 75 %, modèle statistique 20 %, Elo 5 % » */
export const sharesText = (s) => `marché ${fmt.pct(s.market)}, modèle statistique ${fmt.pct(s.model)}${s.elo === null ? '' : `, Elo ${fmt.pct(s.elo)}`}`;

/** use of the data -> badge, class, count in the introduction */
const USES = {
  probability: ['Dans le calcul', '', 'dans le calcul'],
  model: ['Dans le modèle de contrôle', '', 'dans le modèle de contrôle'],
  warning: ['Signal d’alerte', 'check', 'en signal d’alerte'],
  information: ['Information', '', 'en information'],
  unavailable: ['Non disponible', 'off', 'non disponibles'],
};
/** What only feeds the statistical model: it leaves the final probability as soon as the model weighs nothing in it. */
const MODEL_ONLY = ['expected_goals'];
/** Beyond this length what was measured opens on demand: cutting it could drop the reservation that ends it. */
const LONG_TEXT = 330;

export function parametersFold() {
  const control = sourceWeights()?.marketAlone ?? false;
  // An analysis kept by a phone since before 30/12/2026 still holds an order about the line-ups that the tool now deals with itself.
  const said = (p) => (p.where ? { ...p, where: p.where.replace(/ ?\S+ les compositions avant de parier\./, '') } : p);
  const list = (store.site?.parameters ?? []).map(said).map((p) => (control && p.use === 'probability' && MODEL_ONLY.includes(p.key) ? { ...p, use: 'model' } : p));
  const title = 'Tous les paramètres';
  if (!list.length) return fold('r-params', title, note('La liste des paramètres étudiés arrive avec la prochaine analyse.'));
  const order = Object.keys(USES);
  const rows = [...list].sort((a, b) => order.indexOf(a.use) - order.indexOf(b.use));
  const counts = order.map((u) => [list.filter((p) => p.use === u).length, USES[u][2]]).filter(([n]) => n).map(([n, t]) => `${fmt.int(n)} ${t}`);
  return fold(
    'r-params',
    title,
    [
      note(`« Dans le calcul » : le paramètre compte déjà dans les cotes du marché ou dans le modèle statistique. ${control ? '« Dans le modèle de contrôle » : il n’entre que dans le modèle statistique, qui sert aujourd’hui de contrôle et de secours, pas à fixer la probabilité. ' : ''}Une correction de plus n’est ajoutée que si un test sur les saisons passées montre qu’elle améliore vraiment les prévisions. Le reste est affiché pour information ou sert de signal d’alerte. En tout : ${counts.join(', ')}.`),
      h(
        'ul',
        { class: 'params' },
        rows.map((p) => {
          const [label, cls] = USES[p.use] ?? [p.useLabel ?? 'Information', ''];
          return h(
            'li',
            null,
            h('div', { class: 'param-top' }, h('b', null, p.name), h('span', { class: `badge ${cls}`.trim() }, label)),
            !p.measured ? null : p.measured.length > LONG_TEXT ? [p.where ? h('p', null, p.where) : null, more('Ce qui a été mesuré', note(p.measured))] : [h('p', null, p.measured), p.where ? note(p.where) : null],
          );
        }),
      ),
    ],
    { hint: `${fmt.int(list.length)} étudiés` },
  );
}

const TESTED = [['x12', 'Résultat'], ['over25', 'Plus ou moins 2,5 buts'], ['btts', 'Les 2 équipes marquent']];
const GAP_NAMES = { H: 'victoire à domicile', D: 'match nul', A: 'victoire à l’extérieur', O: 'plus de 2,5 buts', Y: 'les 2 équipes marquent' };

/** Where what was announced for a championship is off by more than twice the statistical uncertainty. */
const wideGaps = (r) =>
  TESTED.flatMap(([k]) => Object.entries(r?.[k]?.gaps ?? {}))
    .filter(([side, g]) => GAP_NAMES[side] && g.se > 0 && Math.abs(g.gap) > 2 * g.se)
    .map(([side, g]) => `${GAP_NAMES[side]} : annoncé ${fmt.pct(g.said)}, observé ${fmt.pct(g.happened)}`);

export function leaguesFold() {
  const leagues = Object.entries(store.site?.leagues ?? {}).filter(([, l]) => l?.profile);
  const title = 'Par championnat';
  if (!leagues.length) return fold('r-leagues', title, note('Le profil des championnats arrive avec le prochain test sur les saisons passées.'));
  leagues.sort((a, b) => (b[1].reliability?.x12?.skill ?? -1) - (a[1].reliability?.x12?.skill ?? -1));
  const skill = (s) => (s == null ? '–' : s < 0.0005 ? 'rien de plus' : fmt.pct(s, 1));
  return fold(
    'r-leagues',
    title,
    [
      note('Comment chaque championnat joue d’habitude, et ce que l’outil apporte : de combien ses probabilités sont plus justes que les simples habitudes du championnat. Du mieux lu au moins bien lu, pour le résultat.'),
      h(
        'ul',
        { class: 'params' },
        leagues.map(([code, { profile, reliability }]) => {
          const gaps = wideGaps(reliability);
          return h(
            'li',
            null,
            h('div', { class: 'param-top' }, h('b', null, LEAGUE_NAMES[code] ?? code), h('span', { class: 'sub' }, `${fmt.season(profile.from)} à ${fmt.season(profile.to)}`)),
            h('p', null, profile.text),
            reliability ? note('Apport de l’outil — ', TESTED.map(([k, name], i) => [i ? ' · ' : '', `${name} : `, h('b', null, skill(reliability[k]?.skill))])) : null,
            gaps.length ? note(`Écart à surveiller — ${gaps.join(' ; ')}.`) : null,
          );
        }),
      ),
      note('Un écart isolé peut venir du hasard : sur autant de mesures, quelques-uns sont attendus même avec des probabilités justes.'),
    ],
    { hint: `${fmt.int(leagues.length)} championnats` },
  );
}

/** Long odds, family by family: what past seasons observed, and what the prices displayed today cost on average by our own figures. */
function longOddsTable() {
  const measured = store.backtest?.metrics?.longOdds;
  if (!measured) return null;
  const { minOdd, maxOdd } = longRange();
  const costs = new Map();
  for (const m of store.matches) for (const s of m.selections) if (s.odd >= minOdd && s.odd <= maxOdd && s.ev != null) costs.set(s.family, [...(costs.get(s.family) ?? []), s.ev]);
  const margins = new Map((store.site?.days ?? []).map((d) => d.picks?.pepite).filter((p) => p?.overround && p.family).map((p) => [p.family, p.overround.mean - 1]));
  const rows = Object.entries(measured).filter(([f, x]) => x.n >= 1000 && !['COR', 'CARD'].includes(f)).sort((a, b) => b[1].n - a[1].n);
  if (!rows.length) return null;
  const mean = (v) => v.reduce((s, x) => s + x, 0) / v.length;
  return [
    h('div', { class: 'table-wrap' }, table(['Type de pari', { r: 'Annoncé' }, { r: 'Observé' }, { r: 'Cas' }, { r: 'Par euro misé' }], rows.map(([f, x]) => {
      const c = costs.get(f);
      return h('tr', null, td(familyName(f)), tdr(fmt.pct(x.meanP, 1)), tdr(fmt.pct(x.hitRate, 1)), tdr(fmt.int(x.n)), tdr(c?.length >= 20 ? fmt.signed(mean(c), 0) : '–'));
    }), { cls: 'compact' })),
    note(`Annoncé et observé : paris passés dont la cote juste est de 15 à 50. « Par euro misé » : rendement moyen, selon nos probabilités, des cotes Winamax de ${fmt.int(minOdd)} à ${fmt.int(maxOdd)} relevées dans cette analyse (au moins 20 cotes).`),
    margins.size ? note(`Marge de Winamax mesurée : ${[...margins].map(([f, x]) => `${familyName(f)}, ${fmt.pct(x)}`).join(' ; ')}.`) : null,
  ];
}

export function findingsFold() {
  const e = store.site?.evidence;
  const fresh = e?.withBook?.x12;
  const counts = e?.counts;
  const recal = e?.recalibration;
  const weather = store.site?.parameters?.find((p) => p.key === 'weather');
  const long = longOddsTable();
  const seasons = (x) => `${fmt.int(x.seasonsImproved)} saison${x.seasonsImproved > 1 ? 's' : ''} sur ${fmt.int(x.seasons)}`;
  const better = (c) => fmt.pct(c.gain / c.baselineLogLoss, 1);
  const items = [
    fresh
      ? h('li', null, h('b', null, fresh.gain > 0 ? 'Une cote lue juste avant le match aide un peu. ' : 'Une cote lue juste avant le match n’aide pas. '), `Log loss ${fresh.gain > 0 ? 'réduite' : 'augmentée'} de ${fmt.num(Math.abs(fresh.gain), 4)} (à ${fmt.num(fresh.gainSe, 4)} près) sur ${fmt.int(fresh.n)} matchs, mieux dans ${seasons(fresh)}. `, e.withBook.note)
      : null,
    counts?.corners || counts?.cards
      ? h('li', null, h('b', null, 'Corners et cartons : un peu mieux que les habitudes. '), [counts.corners ? `Corners : prévision ${better(counts.corners)} plus juste que la moyenne du championnat, mieux dans ${seasons(counts.corners)}. ` : '', counts.cards ? `Cartons : ${better(counts.cards)}, mieux dans ${seasons(counts.cards)}. ` : ''], 'Ils restent une information : ces paris ne sont pas autorisés en France.')
      : null,
    recal ? h('li', null, h('b', null, recal.applied ? 'Des corrections de calibrage sont appliquées. ' : 'Aucun recalibrage retenu. '), `${fmt.int(recal.tested)} types de pari testés. ${recal.note}`) : null,
    weather ? h('li', null, h('b', null, 'Météo : une information, pas un avantage. '), weather.where, more('Le verdict du test', note(weather.measured))) : null,
    long ? h('li', null, h('b', null, 'Grosses cotes : des probabilités justes, des prix chers. '), 'Les événements rares se produisent à peu près aussi souvent qu’annoncé, mais Winamax les paie bien moins que leur cote juste.', long) : null,
  ].filter(Boolean);
  return fold('r-findings', 'Ce que les derniers tests ont montré', items.length ? h('ul', { class: 'params' }, items) : note('Aucun résultat supplémentaire dans cette analyse.'));
}
