// Reliability: what the walk-forward test on past seasons measured, shown as it is.

import { store, ui, rerender, FAMILY_ORDER, MAIN_FAMILIES, familyName, familyOf } from './data.js';
import { h, svg, fmt, bindTip, fold, kpi, note, roiBadge, table, td, tdr } from './util.js';
import { LEAGUE_NAMES, findingsFold, leaguesFold, parametersFold, sharesText, sourceWeights } from './parameters.js';
import { playersFinding } from './players.js';

function calibrationChart(bins) {
  // Drawn at the width of a phone, so that its text keeps the size written in the style sheet.
  const W = 340;
  const H = 330;
  const m = { l: 50, r: 22, t: 32, b: 50 };
  const x = (v) => m.l + v * (W - m.l - m.r);
  const y = (v) => H - m.b - v * (H - m.t - m.b);
  const root = svg('svg', { class: 'chart', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Probabilité annoncée comparée à la fréquence observée' });
  for (const t of [0, 0.25, 0.5, 0.75, 1]) {
    root.append(svg('line', { class: t === 0 ? 'base' : 'grid', x1: x(0), x2: x(1), y1: y(t), y2: y(t) }), svg('text', { x: x(0) - 8, y: y(t) + 5, 'text-anchor': 'end' }, fmt.pct(t)), svg('text', { x: x(t), y: y(0) + 20, 'text-anchor': 'middle' }, fmt.pct(t)));
  }
  const angle = (-Math.atan2(y(0) - y(1), x(1) - x(0)) * 180) / Math.PI;
  root.append(
    svg('line', { class: 'base', x1: x(0), x2: x(0), y1: y(0), y2: y(1) }),
    svg('line', { class: 'ideal', x1: x(0), y1: y(0), x2: x(1), y2: y(1) }),
    svg('text', { x: x(0.3), y: y(0.3) - 26, 'text-anchor': 'middle', transform: `rotate(${angle} ${x(0.3)} ${y(0.3) - 26})` }, 'calibrage parfait'),
    svg('text', { x: x(0.5), y: H - 5, 'text-anchor': 'middle' }, 'Probabilité annoncée'),
    svg('text', { x: 0, y: 14 }, 'Fréquence observée'),
  );
  for (const b of bins) root.append(svg('line', { class: 'err', x1: x(b.meanP), x2: x(b.meanP), y1: y(Math.max(0, b.hitRate - 2 * b.se)), y2: y(Math.min(1, b.hitRate + 2 * b.se)) }));
  for (const b of bins) {
    const hit = svg('circle', { class: 'hit', cx: x(b.meanP), cy: y(b.hitRate), r: 12, tabindex: 0, 'aria-label': `Annoncé ${fmt.pct(b.meanP, 1)}, observé ${fmt.pct(b.hitRate, 1)}, ${fmt.int(b.n)} cas` });
    bindTip(hit, () => [h('b', null, `Annoncé ${fmt.pct(b.meanP, 1)} → observé ${fmt.pct(b.hitRate, 1)}`), `${fmt.int(b.n)} sélections testées · écart ${fmt.signed(b.hitRate - b.meanP, 1).replace(' %', ' pt')}`]);
    root.append(hit, svg('circle', { class: 'dot', cx: x(b.meanP), cy: y(b.hitRate), r: 4.5 }));
  }
  return root;
}

/** What the page says whether or not the backtest is there, and the way to the two pages without an entry in the bars. */
const studied = () => h('div', { class: 'folds' }, parametersFold(), leaguesFold(), findingsFold(), playersFinding());
const links = () => h('p', { class: 'links' }, h('a', { class: 'textlink', href: '#methode' }, 'Comment ça marche ›'), h('a', { class: 'textlink', href: '#cotes' }, 'Où parier : comparer les sites ›'));

/** Margin of error of a return: two standard errors. null when the backtest does not give it. */
const margin = (s) => (Number.isFinite(s.roiSe) ? 2 * s.roiSe : null);
/** Whether chance alone may explain the return. Without a margin nothing is claimed. */
const unclear = (s) => margin(s) !== null && Math.abs(s.roi) < margin(s);
const plusMinus = (x) => `±\u00a0${fmt.num(100 * x, 1)}`;

/** A return measured on past seasons, with its margin; green or red only when it differs from zero by more than that. */
function measuredReturn(s) {
  if (s.bets < 100) return h('span', { class: 'muted' }, 'trop peu de paris');
  if (margin(s) === null) return roiBadge(s.roi, PAST);
  const error = [' ', h('span', { class: 'muted' }, plusMinus(margin(s)))];
  return unclear(s) ? [h('span', { class: 'ev roi', title: PAST }, fmt.signed(s.roi, 1)), error, ' ', h('span', { class: 'badge' }, 'non distinguable de zéro')] : [roiBadge(s.roi, PAST), error];
}
const PAST = 'Rendement constaté sur les saisons passées';

/** Best prices that no market can offer: an error of the source, never bet on in the test. */
function excludedNote(s) {
  const n = s?.excluded;
  if (!(n > 0)) return null;
  return note(n > 1
    ? `${fmt.int(n)} paris à la meilleure cote ont été écartés de la règle « valeur » : leurs cotes étaient impossibles (erreur dans le fichier source).`
    : '1 pari à la meilleure cote a été écarté de la règle « valeur » : sa cote était impossible (erreur dans le fichier source).');
}

/** The backtest is written in one go: a file without one of its parts is not usable. */
const complete = (b) => Boolean(b?.metrics?.overall?.blend && b.metrics.overall.market && b.liveWeights?.x12?.full && b.liveWeights.n && b.strategies && b.calibration && b.seasons?.length && b.leagues);

export function renderReliability() {
  const b = store.backtest;
  if (!complete(b)) return h('div', { class: 'page' }, h('section', { class: 'page-head' }, h('h1', null, 'Fiabilité')), h('p', { class: 'card empty' }, 'Le test sur les saisons passées n’a pas encore été calculé.'), studied(), links());
  const o = b.metrics.overall;
  const w = sourceWeights();
  const st = b.strategies;
  const allLose = [st.favouriteAvg, st.p70Avg, st.confianceAvg].every((x) => x.roi < 0);
  // Every kind of selection has its own table. The headline gap is the worst one found among the simple
  // markets, in a slice large enough (1 000 cases) for the gap not to be mostly chance.
  const byKey = b.calibrationByKey ?? {};
  const keyLabel = (k) => b.calibrationLabels?.[k] ?? k;
  const mainKeys = Object.keys(byKey).filter((k) => MAIN_FAMILIES.includes(familyOf(k)));
  let worst = { gap: 0, key: null, bin: null };
  for (const k of mainKeys) for (const x of byKey[k]) if (x.n >= 1000 && Math.abs(x.hitRate - x.meanP) > worst.gap) worst = { gap: Math.abs(x.hitRate - x.meanP), key: k, bin: x };
  const worstGap = worst.gap;
  const ahGap = Math.max(0, ...(b.calibration['AH-'] ?? []).filter((x) => x.n >= 500).map((x) => x.meanP - x.hitRate));
  const lw = b.liveWeights;
  const seasonsAll = Object.values(b.metrics.perSeason ?? {}).filter((v) => v.blend && v.market);
  const seasonsBetter = seasonsAll.filter((v) => v.blend.logLoss < v.market.logLoss).length;
  const times = (x) => `× ${fmt.num(x, 2)}`;
  const corrections = [
    lw.drawBias?.full ? ['Match nul', times(Math.exp(lw.drawBias.full)), 'Toutes les sources annoncent un peu trop peu de nuls.'] : null,
    lw.overBias ? ['Plus de 2,5 buts', times(Math.exp(lw.overBias)), 'Léger relèvement du nombre de buts.'] : null,
    lw.tilt?.home ? ['Victoire à domicile, par but d’écart au-delà du premier', times(Math.exp(-lw.tilt.home)), 'Les modèles de buts prévoient trop de larges victoires.'] : null,
    lw.tilt?.away ? ['Victoire à l’extérieur, par but d’écart au-delà du premier', times(Math.exp(-lw.tilt.away)), 'Même correction pour l’équipe qui se déplace.'] : null,
    lw.tilt?.draw ? ['Nul 2-2 par rapport au 1-1 (et 1-1 par rapport au 0-0)', times(Math.exp(lw.tilt.draw)), 'Trop de 0-0 annoncés, pas assez de 2-2 et de 3-3.'] : null,
    lw.htft && lw.htft.level !== 1 ? ['Mi-temps / fin : équipe en tête à la pause, rejointe à la fin', times(lw.htft.level), 'Les deux mi-temps ne sont pas indépendantes.'] : null,
    lw.htft && lw.htft.turn !== 1 ? ['Mi-temps / fin : équipe menée à la pause qui gagne', times(lw.htft.turn), 'Les retournements sont plus fréquents que ne le dit le calcul brut.'] : null,
  ].filter(Boolean);
  const fams = FAMILY_ORDER.filter((f) => b.calibration[f]?.some((x) => x.n >= 150));
  const keyOptions = mainKeys.filter((k) => byKey[k].filter((x) => x.n >= 150).length >= 3);
  if (!fams.includes(ui.calFamily) && !keyOptions.includes(ui.calFamily)) ui.calFamily = fams[0];
  const bins = (b.calibration[ui.calFamily] ?? byKey[ui.calFamily]).filter((x) => x.n >= 150).map((x) => ({ ...x, se: x.se ?? Math.sqrt(Math.max(x.hitRate * (1 - x.hitRate), 1e-6) / x.n) }));

  const srcRow = (name, s, key = false) => (s ? h('tr', { class: key ? 'is-key' : null }, td(name), tdr(fmt.pct(s.accuracy, 1)), tdr(fmt.num(s.logLoss, 4)), tdr(fmt.num(s.rps, 4)), tdr(fmt.int(s.n))) : null);
  const stratRow = (name, s, price) => h('tr', null, td(name), td(price), tdr(fmt.int(s.bets)), tdr(fmt.pct(s.hitRate, 1)), tdr(fmt.odd(s.meanOdd)), tdr(measuredReturn(s), 'ret'));
  const leagues = Object.entries(b.metrics.perLeague ?? {}).sort((x, y) => x[1].blend.logLoss - y[1].blend.logLoss);

  return h(
    'div',
    { class: 'page' },
    h(
      'section',
      { class: 'page-head' },
      h('h1', null, 'Fiabilité'),
      h(
        'p',
        { class: 'lede' },
        `Le moteur a été rejoué match par match sur ${b.seasons.length} saisons (${fmt.season(b.seasons[0])} à ${fmt.season(b.seasons.at(-1))}) et ${b.leagues.length} championnats, en n’utilisant à chaque fois que les données connues avant le coup d’envoi. Voici les résultats bruts.`,
      ),
      h(
        'div',
        { class: 'kpis' },
        kpi('Matchs testés', fmt.int(o.blend.n), `${fmt.int(b.forecasts)} prévisions générées`),
        kpi('Bon résultat 1N2', fmt.pct(o.blend.accuracy, 1), `issue la plus probable · marché seul : ${fmt.pct(o.market.accuracy, 1)}`),
        kpi('Écart maximal de calibrage', fmt.points(worstGap), worst.key ? `« ${keyLabel(worst.key)} » : annoncé ${fmt.pct(worst.bin.meanP, 1)}, observé ${fmt.pct(worst.bin.hitRate, 1)} · marchés simples, tranches de 1 000 cas et plus` : 'marchés simples, tranches de 1 000 cas et plus'),
        kpi('Jouer chaque favori', fmt.signed(st.favouriteAvg.roi, 1), `rendement à la cote moyenne, ${fmt.int(st.favouriteAvg.bets)} paris${margin(st.favouriteAvg) === null ? '' : ` · marge d’erreur ${plusMinus(margin(st.favouriteAvg))}`}`),
      ),
    ),
    h(
      'section',
      { class: 'section' },
      h('h2', null, 'Ce qu’il faut retenir'),
      h(
        'ul',
        { class: 'card findings' },
        h('li', null, h('b', null, 'Les probabilités sont justes en moyenne. '), `Quand le moteur annonce 70 %, l’événement se produit environ 70 fois sur 100. Sur les marchés simples (résultat, double chance, nombre de buts, buts par équipe, les deux équipes marquent), mesurés type de pari par type de pari, l’écart le plus grand dans une tranche de 1 000 cas ou plus est de ${fmt.points(worstGap)}.`),
        h(
          'li',
          null,
          h('b', null, 'Le marché est la source la plus fiable. '),
          w ? `Pondérations apprises sur ${fmt.int(b.liveWeights.n.full)} prévisions, pour le résultat : ${sharesText(w.result)}${w.goals ? ` ; pour le « plus de 2,5 buts » : ${sharesText(w.goals)}` : ''}. ` : null,
          `Le modèle statistique et l’Elo, seuls, sont moins précis que la moyenne des cotes de nombreux bookmakers${w?.marketAlone ? ' et ne lui ajoutent rien de mesurable. Ils servent de contrôle, et de secours quand il n’y a pas de cote de référence' : ''}.`,
        ),
        seasonsAll.length >= 3 && seasonsBetter === seasonsAll.length
          ? h('li', null, h('b', null, 'La probabilité retenue fait un peu mieux que le marché moyen. '), `Sur chacune des ${seasonsAll.length} saisons testées, la probabilité retenue est plus juste que la moyenne des cotes d’avant-match (log loss ${fmt.num(o.blend.logLoss, 4)} contre ${fmt.num(o.market.logLoss, 4)}), grâce à la correction du match nul. L’écart est faible${o.closing ? `, et les cotes de clôture restent meilleures (${fmt.num(o.closing.logLoss, 4)})` : ''}.`)
          : null,
        ahGap > 0.01
          ? h('li', null, h('b', null, 'Les handicaps côté favori restent surestimés. '), `Une équipe qui doit gagner par deux buts ou plus y parvient moins souvent qu’annoncé : jusqu’à ${fmt.points(ahGap)} d’écart, même après la correction apprise sur les saisons passées. Ces paris sont affichés pour information et ne sont jamais retenus dans les sélections du jour.`)
          : null,
        h('li', null, h('b', null, 'Une probabilité élevée n’est pas un pari gagnant. '), `Jouer toutes les sélections à 70 % et plus cotées au moins 1,25, à la cote moyenne du marché, a rendu ${fmt.signed(st.p70Avg.roi, 1)}${margin(st.p70Avg) === null ? '' : ` (${plusMinus(margin(st.p70Avg))})`} sur ${fmt.int(st.p70Avg.bets)} paris, avec ${fmt.pct(st.p70Avg.hitRate)} de réussite${unclear(st.p70Avg) ? '. Avec cette marge d’erreur, le test ne prouve ni un gain ni une perte.' : st.p70Avg.roi < 0 ? ' : la cote payée ne couvre pas les échecs.' : '.'}`),
        h('li', null, h('b', null, allLose ? 'L’outil ne bat pas le bookmaker. ' : 'Aucun gain n’est garanti. '), allLose ? 'Aucune des règles de pari testées n’est gagnante à la cote moyenne du marché. L’outil sert à savoir ce qui est le plus probable et ce que coûte chaque cote.' : 'Les règles de pari testées donnent des rendements proches de zéro, positifs ou négatifs selon la règle : rien qui permette de compter sur un gain.'),
      ),
    ),
    studied(),
    h(
      'section',
      { class: 'section' },
      h('h2', null, 'Calibrage : probabilité annoncée contre fréquence observée'),
      h('p', { class: 'lead' }, 'Chaque point regroupe les sélections annoncées dans une même tranche de 5 points. Sur la diagonale, la probabilité annoncée est exactement la fréquence réelle. Le trait vertical donne la marge d’incertitude statistique. Mesure des probabilités calculées sans cote récente. La vue par marché mélange plusieurs types de pari ; la colonne « Historique » des fiches de match et les sélections du jour utilisent toujours la mesure propre à chaque type de pari.'),
      h(
        'div',
        { class: 'card' },
        h('div', { class: 'toolbar pad-top' }, h('label', { for: 'f-cal' }, 'Marché ', h('select', { id: 'f-cal', onchange: (e) => ((ui.calFamily = e.target.value), rerender()) }, h('optgroup', { label: 'Vue d’ensemble par marché' }, fams.map((f) => h('option', { value: f, selected: f === ui.calFamily }, familyName(f)))), keyOptions.length ? h('optgroup', { label: 'Par type de pari' }, keyOptions.map((k) => h('option', { value: k, selected: k === ui.calFamily }, keyLabel(k)))) : null)), h('span', { class: 'muted' }, `${fmt.int(bins.reduce((s, x) => s + x.n, 0))} sélections testées`)),
        h('div', { class: 'chart-box' }, calibrationChart(bins)),
        h('details', { class: 'tableview' }, h('summary', null, 'Voir les chiffres'), table(['Tranche', { r: 'Annoncé' }, { r: 'Observé' }, { r: 'Cas' }], bins.map((x) => h('tr', null, td(`${fmt.pct(x.lo)} – ${fmt.pct(x.hi)}`), tdr(fmt.pct(x.meanP, 1)), tdr(fmt.pct(x.hitRate, 1)), tdr(fmt.int(x.n)))))),
      ),
    ),
    fold(
      'r-sources',
      'Justesse de chaque source sur le résultat 1N2',
      [
      h('p', { class: 'lead' }, 'Log loss et RPS mesurent la qualité des probabilités : plus c’est bas, mieux c’est. La clôture désigne les cotes juste avant le coup d’envoi, la référence la plus dure à battre.'),
      h(
        'div',
        { class: 'table-wrap' },
        table(['Source', { r: 'Bon résultat' }, { r: 'Log loss' }, { r: 'RPS' }, { r: 'Matchs' }], [
          srcRow('Probabilité retenue', o.blend, true),
          srcRow('Marché, cotes moyennes avant-match', o.market),
          srcRow('Marché, cotes de clôture', o.closing),
          srcRow('Modèle statistique seul', o.model),
          srcRow('Elo seul', o.elo),
        ]),
      ),
    ]),
    corrections.length
      ? fold(
          'r-corrections',
          'Corrections apprises sur les saisons passées',
          [
          h('p', { class: 'lead' }, `Poids appliqué à chaque cas avant le recalage final de la grille des scores sur les probabilités de résultat. Ces coefficients sont recalculés à chaque test, sur ${fmt.int(lw.tilt?.n ?? lw.n.full)} prévisions ; pendant le test, un match n’est jugé qu’avec des coefficients appris sur les saisons précédentes.`),
          h('div', { class: 'table-wrap' }, table(['Correction', { r: 'Coefficient' }, 'Pourquoi'], corrections.map(([name, value, why]) => h('tr', null, td(name), tdr(value), td(why))))),
        ])
      : null,
    fold(
      'r-rules',
      'Si on avait parié mécaniquement',
      [
      h(
        'p',
        { class: 'lead' },
        'Rendement pour 1 € misé à chaque pari, sur le 1N2 et le plus ou moins 2,5 buts. « Moyenne » : cote moyenne des bookmakers. « Meilleure » : la plus haute cote du marché ce jour-là, qu’un seul bookmaker n’offre presque jamais. Les cotes Winamax étant en général sous la moyenne, le rendement réel y serait plus bas : c’est ce que mesure la page Bilan.',
        Object.values(st).some((s) => margin(s) !== null) ? ' « ± » : la marge d’erreur due au hasard, en points. Quand elle dépasse le rendement, rien ne montre que la règle gagne ou perd.' : null,
      ),
      h(
        'div',
        { class: 'table-wrap' },
        table(['Règle', 'Cote', { r: 'Paris' }, { r: 'Réussite' }, { r: 'Cote moy.' }, { r: 'Rendement' }], [
          stratRow('Le favori de chaque match', st.favouriteAvg, 'moyenne'),
          stratRow('Toute sélection à 70 % et plus (cote ≥ 1,25)', st.p70Avg, 'moyenne'),
          stratRow('Toute sélection à 70 % et plus (cote ≥ 1,25)', st.p70Max, 'meilleure'),
          stratRow('La plus probable de chaque jour (cote ≥ 1,25)', st.confianceAvg, 'moyenne'),
          stratRow('La plus probable de chaque jour (cote ≥ 1,25)', st.confianceMax, 'meilleure'),
          stratRow('Valeur calculée de +3 % et plus', st.value3Avg, 'moyenne'),
          stratRow('Valeur calculée de +3 % et plus', st.value3Max, 'meilleure'),
        ]),
      ),
      excludedNote(st.value3Max),
    ]),
    fold(
      'r-detail',
      'Saison par saison, championnat par championnat',
      [
      h(
        'div',
        { class: 'two' },
        h(
          'div',
          { class: 'table-wrap' },
          table(['Saison', { r: 'Matchs' }, { r: 'Bon résultat' }, { r: 'Log loss' }, { r: 'Marché' }], Object.entries(b.metrics.perSeason ?? {}).map(([s, v]) => h('tr', null, td(fmt.season(s)), tdr(fmt.int(v.blend.n)), tdr(fmt.pct(v.blend.accuracy, 1)), tdr(fmt.num(v.blend.logLoss, 4)), tdr(fmt.num(v.market.logLoss, 4))))),
        ),
        h(
          'div',
          { class: 'table-wrap' },
          table(['Championnat', { r: 'Matchs' }, { r: 'Bon résultat' }, { r: 'Log loss' }], leagues.map(([code, v]) => h('tr', null, td(LEAGUE_NAMES[code] ?? code), tdr(fmt.int(v.blend.n)), tdr(fmt.pct(v.blend.accuracy, 1)), tdr(fmt.num(v.blend.logLoss, 4))))),
        ),
      ),
      h('p', { class: 'note end' }, `Test calculé le ${fmt.stamp(b.generatedAt)}. Un championnat au log loss plus bas est plus prévisible, pas forcément plus rentable.`),
    ]),
    links(),
  );
}
