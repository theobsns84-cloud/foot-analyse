// Track record in real conditions ("Bilan") and the method page.

import { store, matchHash, longRange } from './data.js';
import { h, fmt, fold, kpi, note, roiBadge as returnBadge, table, td, tdr } from './util.js';
import { LEAGUE_NAMES, sharesText, sourceWeights } from './parameters.js';

const KIND_NAMES = { confiance: 'Confiance', combine: 'Combiné', fun: 'Fun', pepite: 'Pépite' };
const KIND_CLASS = { confiance: 'conf', combine: 'combi', fun: 'fun', pepite: 'pepite' };
const STATUS = {
  pending: ['En attente', ''],
  won: ['Gagné', ' won'],
  lost: ['Perdu', ' lost'],
  void: ['Annulé', ''],
};

function statusBadge(status) {
  const [label, cls] = STATUS[status] ?? STATUS.pending;
  return h('span', { class: `badge${cls}` }, label);
}

const roiBadge = (r) => returnBadge(r, 'Rendement constaté sur les paris réglés');

const CLV_ROWS = [['shown', 'Toutes les sélections montrées'], ['kept', 'Gardées jusqu’au match'], ['replaced', 'Remplacées avant le match']];

/** Did the price go down after we showed it? `clv` of the summary, over every selection shown, the replaced ones included. */
function closingBlock(clv) {
  const title = h('h2', null, 'La cote a-t-elle baissé après notre sélection ?');
  if (!clv?.shown) return h('section', { class: 'section' }, title, note('Suivi des cotes non disponible dans cette analyse.'));
  const hours = fmt.int(clv.windowHours ?? 2);
  const count = (n, one, many) => (n ? `${fmt.int(n)} ${n > 1 ? many : one}` : null);
  const others = [
    count(clv.open, 'attend encore son match', 'attendent encore leur match'),
    count(clv.tooEarly, `relue trop tôt (plus de ${hours} h avant le match)`, `relues trop tôt (plus de ${hours} h avant le match)`),
    count(clv.unmeasured, 'sans deuxième relevé', 'sans deuxième relevé'),
  ].filter(Boolean);
  return h(
    'section',
    { class: 'section' },
    title,
    h('p', { class: 'lead' }, 'Quand la cote baisse entre notre sélection et le coup d’envoi, c’est que nous l’avions relevée à un bon prix. Sur beaucoup de paris, c’est un signe plus rapide que les résultats, mais pas une garantie de gain.'),
    h(
      'div',
      { class: 'card pad clv' },
      clv.n
        ? [
            h('p', null, 'Sur ', h('b', null, count(clv.n, 'sélection mesurée', 'sélections mesurées')), ', la cote avait baissé dans ', h('b', null, fmt.pct(clv.beatShare)), ' des cas.', clv.mean == null ? null : [' Notre première cote était en moyenne ', h('b', null, `${fmt.pct(Math.abs(clv.mean), 1)} ${clv.mean < 0 ? 'plus basse' : 'plus haute'}`), ' que la dernière avant le match.']),
            clv.n < 30 ? note('Trop peu de mesures pour conclure.') : null,
            h('div', { class: 'table-wrap' }, table(['', { r: 'Mesurées' }, { r: 'Cote en baisse' }, { r: 'Écart moyen' }], CLV_ROWS.map(([k, name]) => h('tr', null, td(name), tdr(fmt.int(clv[k]?.n)), tdr(fmt.pct(clv[k]?.beatShare)), tdr(fmt.signed(clv[k]?.mean, 1)))), { cls: 'compact' })),
          ]
        : h('p', null, `Pas encore de mesure : il faut une analyse dans les ${hours} heures avant le match.`),
      others.length ? note(`${clv.n ? 'Non comptées' : 'Pour l’instant'} : ${others.join(', ')}.`) : null,
      clv.tooEarly && clv.drift != null ? note(`Relevés trop tôt : écart moyen de ${fmt.signed(clv.drift, 1)}, à ne pas confondre avec la mesure ci-dessus.`) : null,
      clv.roiFirstN ? note(`Sur ${count(clv.roiFirstN, 'pari réglé', 'paris réglés')} : rendement de ${fmt.signed(clv.roiFirst, 1)} à la première cote montrée, ${fmt.signed(clv.roiRecorded, 1)} à la cote enregistrée au coup d’envoi.`) : null,
      clv.since ? note(`Mesure faite sur les sélections depuis le ${fmt.day(clv.since).toLowerCase()}.`) : null,
    ),
    note('La pépite n’est pas comptée ici.'),
  );
}

export function renderLedger() {
  const l = store.ledger;
  const head = h('section', { class: 'page-head' }, h('h1', null, 'Bilan réel'), h('p', { class: 'lede' }, 'Les tests sur les saisons passées utilisent les cotes moyennes du marché. Ici, les sélections du jour sont enregistrées à chaque analyse, avant le coup d’envoi, avec leur cote Winamax du moment, puis comparées au résultat. C’est la seule mesure de l’outil aux cotes réellement disponibles.'));
  if (!l) return h('div', { class: 'page' }, head, h('div', { class: 'card pad' }, h('p', null, 'Le suivi commencera à la prochaine analyse.')));

  const s = l.summary.picks;
  const f = l.summary.forecasts;
  const all = s.all;
  const fig = (label, value) => h('div', null, h('dt', null, label), h('dd', null, value));
  const kindCard = (kind) => {
    const k = s[kind];
    if (!k) return h('div', { class: `card pad ${KIND_CLASS[kind]}` }, h('h3', { class: 'kind' }, KIND_NAMES[kind]), note('Suivi à partir de la prochaine analyse.'));
    return h(
      'div',
      { class: `card pad ${KIND_CLASS[kind]}` },
      h('h3', { class: 'kind' }, KIND_NAMES[kind]),
      // Nothing settled yet: a grid of dashes would say less than one sentence.
      !k.settled ? h('p', { class: 'note' }, `Aucun pari réglé pour l’instant · ${fmt.int(k.pending)} en attente.`) : h('dl', { class: 'figs' }, fig('Réglées', fmt.int(k.settled)), fig('Gagnées', fmt.int(k.won)), fig('Réussite', fmt.pct(k.hitRate, k.hitRate > 0 && k.hitRate < 0.1 ? 1 : 0)), fig('Attendu', fmt.p(k.expectedHitRate)), fig('Cote moyenne', fmt.odd(k.meanOdd)), fig('Rendement', k.settled ? roiBadge(k.roi) : '–'), fig('En attente', fmt.int(k.pending))),
    );
  };
  const entries = [...l.picks].sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0));
  const legCell = (e) =>
    e.legs.map((leg) =>
      h(
        'div',
        { class: 'leg-line' },
        h('span', { class: 'strong' }, leg.selection),
        h('span', { class: 'sub' }, ' · ', e.status === 'pending' ? h('a', { href: matchHash(leg.matchId) }, leg.match) : leg.match, leg.score ? ` · score ${fmt.score(leg.score)}` : '', e.legs.length > 1 ? ` · cote ${fmt.odd(leg.odd)}` : '', leg.result === 'P' ? (leg.assumedVoid ? ' · sans résultat, compté comme annulé (cote 1,00)' : ' · remboursé (cote 1,00)') : ''),
      ),
    );

  // A settled accumulator with a refunded leg ran on its other legs only: show the odd and the probability of that bet,
  // the ones the figures by type use.
  const settledCell = (e, field, show) => {
    const live = e.legs.filter((leg) => leg.result !== 'P');
    const refunded = (e.status === 'won' || e.status === 'lost') && live.length < e.legs.length;
    return refunded ? `${show(live.reduce((x, leg) => x * leg[field], 1))} (au lieu de ${show(e[field])})` : show(e[field]);
  };

  const entryCard = (e) =>
    h(
      'article',
      { class: `card entry ${KIND_CLASS[e.kind]}` },
      h('div', { class: 'entry-top' }, h('span', { class: 'kind' }, KIND_NAMES[e.kind]), h('span', { class: 'entry-day' }, fmt.dayShort(e.day)), statusBadge(e.status)),
      legCell(e),
      h('p', { class: 'entry-figs' }, 'Cote ', h('b', null, settledCell(e, 'odd', fmt.odd)), ' · probabilité ', h('b', null, settledCell(e, 'p', fmt.p))),
    );

  return h(
    'div',
    { class: 'page' },
    head,
    h(
      'div',
      { class: 'kpis' },
      kpi('Sélections réglées', fmt.int(all.settled), `hors pépites · ${fmt.int(all.pending)} en attente de résultat${all.void ? `, ${fmt.int(all.void)} remboursée${all.void > 1 ? 's' : ''}` : ''}`),
      kpi('Réussite', all.settled ? fmt.pct(all.hitRate) : '–', all.settled ? `attendu d’après les probabilités : ${fmt.pct(all.expectedHitRate)}` : 'aucun résultat pour l’instant'),
      kpi('Rendement', all.settled ? fmt.signed(all.roi, 1) : '–', 'pour une unité fictive par sélection'),
      kpi('Suivi commencé le', fmt.dayShort(l.startedAt), `${fmt.int(f.tracked)} matchs suivis`),
    ),
    all.settled === 0
      ? h('p', { class: 'notice' }, h('b', null, 'Le suivi vient de commencer. '), 'Aucune sélection n’est encore réglée : les résultats arrivent un à trois jours après les matchs. Il faudra plusieurs dizaines de sélections réglées avant de lire une tendance, et plusieurs centaines pour un chiffre solide.')
      : all.settled < 30
        ? h('p', { class: 'notice' }, h('b', null, 'Échantillon trop petit pour conclure. '), `Avec ${fmt.int(all.settled)} sélection${all.settled > 1 ? 's' : ''} réglée${all.settled > 1 ? 's' : ''}, la réussite et le rendement dépendent surtout du hasard. Il faut plusieurs dizaines de résultats avant de lire une tendance, et plusieurs centaines pour un chiffre solide.`)
        : null,
    h('section', { class: 'section' }, h('h2', null, 'Par type de sélection'), h('div', { class: 'three' }, ['confiance', 'combine', 'fun'].map(kindCard)), h('div', { class: 'apart' }, note('Pour le plaisir : suivie à part, jamais ajoutée aux totaux ci-dessus.'), kindCard('pepite'))),
    closingBlock(all.clv),
    h(
      'section',
      { class: 'section' },
      h('h2', null, 'Toutes les sélections'),
      entries.length ? h('div', { class: 'stack' }, entries.map(entryCard)) : h('p', { class: 'card empty' }, 'Aucune sélection enregistrée pour l’instant.'),
      fold('b-rules', 'Comment une sélection est enregistrée', h('p', { class: 'note' }, 'Tant que son premier match n’a pas commencé, une sélection déjà affichée est gardée si elle respecte toujours les règles, sauf si une nouvelle analyse en trouve une nettement meilleure : celle-ci la remplace. Elle est figée au coup d’envoi, et aussi, définitivement, dès qu’une analyse trouve l’un de ses matchs déplacé à un autre jour ou annoncé comme commencé. Une fois figée, elle ne change plus, quoi que deviennent les cotes, et n’est jamais retirée. Si une analyse propose ensuite une autre sélection parmi les matchs restants, elle est enregistrée en plus.')),
    ),
    h(
      'section',
      { class: 'section' },
      h('h2', null, 'Prévisions de résultat suivies'),
      h(
        'div',
        { class: 'card pad' },
        f.settled
          ? h(
              'dl',
              { class: 'kv' },
              h('dt', null, 'Matchs réglés'),
              h('dd', null, `${fmt.int(f.settled)} sur ${fmt.int(f.tracked)} suivis`),
              h('dt', null, 'Issue la plus probable correcte'),
              h('dd', null, fmt.pct(f.accuracy, 1), h('small', null, ` · attendu ${fmt.pct(f.expectedAccuracy, 1)}`)),
              h('dt', null, 'La jouer à chaque match, cote Winamax'),
              h('dd', null, roiBadge(f.favouriteRoi)),
            )
          : h('p', null, `${fmt.int(f.tracked)} matchs sont suivis avec leur cote Winamax d’avant-match. Les premiers résultats apparaîtront quelques jours après les matchs, quand la source des résultats sera à jour.`),
      ),
    ),
  );
}

const block = (title, ...content) => h('section', { class: 'section prose' }, h('h2', null, title), content);
const p = (...c) => h('p', null, c);

const item = (name, ...c) => h('li', null, h('b', null, name), c);

/** Every source with its terms. The last readings come from the analysis itself. */
function sourcesBlock() {
  const { sources: src, sourceStatuses, features } = store.site ?? {};
  const statuses = sourceStatuses ?? [];
  const playerSources = [...new Set((store.players?.radar?.leagues ?? []).map((l) => l.attribution).filter(Boolean))];
  return block(
    'D’où viennent les données',
    h(
      'ul',
      null,
      item('football-data.co.uk', ' : résultats depuis 2019-20, tirs, tirs cadrés, corners, cartons, xG (saison en cours seulement), arbitres anglais et écossais, cotes moyennes et maximales du marché. Les résultats attribués sur tapis vert sont écartés.', src?.history ? ` ${fmt.int(src.history.matches)} matchs chargés, dernier résultat connu : ${fmt.day(src.history.lastResult).toLowerCase()}.` : ''),
      item('Pages publiques de winamax.fr', ' : matchs proposés, cotes affichées de chaque marché, compositions. Lecture non officielle, sans compte, à faible cadence. L’outil lit ces pages ; il ne place aucun pari.'),
      item('The Odds API', ` : résultat 1N2 chez d’autres bookmakers. ${features?.oddsFeed?.on ? 'Activée.' : 'Éteinte pour l’instant : elle demande une clé gratuite.'}`),
      item('ClubElo', ' : niveau des clubs, second avis affiché sur les matchs de coupe.'),
      item('Open-Meteo.com', ' (CC BY 4.0) : météo prévue au stade. ', h('b', null, 'Meteostat'), ' (CC BY 4.0) : météo passée, pour tester son effet.'),
      item('Journal officiel (DILA)', ' : interdictions de déplacement de supporters prises par le ministère. ', h('b', null, 'LFP'), ' : décisions disciplinaires de la Ligue 1 et de la Ligue 2, dont les suspensions de joueurs. ', h('b', null, 'Giudice Sportivo'), ' (legab.it) : suspensions de la Serie B.'),
      item('Désignations d’arbitres', ' : football-data.co.uk, ligue1.com, aia-figc.it et rfef.es, quand elles sont publiées.'),
      item('Fichiers ouverts transfermarkt-datasets', ' : historique des arbitres, des buts sur penalty et des buteurs (arrêté en juillet 2026).'),
      playerSources.length ? item('Statistiques de joueurs', ` : ${playerSources.map((t) => t.replace(/[\s.]+$/, '')).join(' ; ')}. Les dates de chaque championnat sont sur la page Joueurs.`) : null,
      item('Wikidata', ' : emplacement des stades.'),
    ),
    statuses.length ? fold('me-status', 'Dernière lecture de ces sources', h('ul', { class: 'plain' }, statuses.map((s) => h('li', null, `${s.label}.`, s.problems?.length ? ` ${s.problems.join(' ')}` : '')))) : null,
  );
}

function coverageBlock() {
  const niche = store.site?.nicheLeagues;
  const names = (list) => list.map((l) => `${l.name} (${l.country})`).join(', ');
  const listed = niche?.followed?.filter((l) => l.listed) ?? [];
  const waiting = niche?.followed?.filter((l) => !l.listed) ?? [];
  return block(
    'Les compétitions',
    p(h('b', null, `Championnats principaux (${Object.keys(LEAGUE_NAMES).length}). `), `${Object.values(LEAGUE_NAMES).join(', ')}. Ce sont les seuls dont les probabilités ont été testées sur cinq saisons, et les seuls qui alimentent les sélections du jour.`),
    p(h('b', null, 'Coupes. '), 'Ligue des Champions, Ligue Europa, Ligue Conférence et principales coupes nationales, quand Winamax les propose. Probabilités tirées des seules cotes, non testées, pour le score après 90 minutes. Hors sélections et hors bilan.'),
    niche
      ? [
          p(h('b', null, 'Championnats secondaires. '), `Montrés pour information, sans sélection. Suivis : ${names(listed)}.`, waiting.length ? ` Prévus dès que Winamax les affichera : ${names(waiting)}.` : ''),
          niche.notCovered?.length ? fold('me-left', 'Championnats laissés de côté, et pourquoi', h('ul', { class: 'plain' }, niche.notCovered.map((l) => h('li', null, h('b', null, `${l.name} (${l.country})`), ` : ${l.reason}`)))) : null,
        ]
      : null,
  );
}

/** How the sources end up in the final probability, from the learned weights: nothing about weights without them. */
function weighing(w) {
  if (!w) return null;
  if (w.marketAlone) return p(`Aujourd’hui, la probabilité du résultat${w.goals ? ' et du « plus de 2,5 buts »' : ''} vient des cotes du marché, légèrement corrigées. Sur des matchs passés que le moteur n’avait pas vus, le modèle statistique et l’Elo n’y ajoutent rien de mesurable : leur poids est de moins de 1 %. Ils servent de contrôle, et de secours quand il n’y a pas de cote de marché.`);
  return p(`Ces sources sont pondérées selon leur justesse mesurée sur des matchs passés que le moteur n’avait pas vus. Pour le résultat : ${sharesText(w.result)}.${w.goals ? ` Pour le « plus de 2,5 buts » : ${sharesText(w.goals)}.` : ''}`);
}

/** What is read of the line-ups and of the suspensions, and what is not. */
function availabilityItems() {
  const { lineups, suspensions } = store.site?.features ?? {};
  const f = lineups?.forecast;
  const last = (s) => (!s.ok ? (s.lastDecision ? `lues en partie, dernière décision lue du ${fmt.dayMonth(s.lastDecision)}` : 'non lues') : `${s.source ? `${s.source}, ` : ''}${s.lastDecision ? `dernière décision lue du ${fmt.dayMonth(s.lastDecision)}` : 'aucune décision trouvée'}`);
  return [
    h('li', null, 'À chaque analyse, l’outil lit la composition que Winamax publie sur la page du match. Officielle, environ une heure avant le coup d’envoi, elle entre dans le calcul des paris sur les joueurs, pas dans celui des quatre sélections. Annoncée sans la mention « officielle », ou seulement probable, elle ne change aucune probabilité : elle retire des propositions les joueurs qui n’y figurent pas.', f?.starters ? ` Sur ${fmt.int(f.starters)} titulaires probables, ${fmt.int(f.confirmed)} l’étaient vraiment (${fmt.int(f.matches)} match${f.matches > 1 ? 's' : ''}).` : null),
    h('li', null, 'Les suspensions sont lues dans les décisions officielles de la Serie B et de la LFP (Ligue 1, Ligue 2), et nulle part ailleurs : elles ne sont pas lues pour LaLiga, LaLiga 2, la Bundesliga ni la Belgique. ', suspensions?.length ? h('ul', { class: 'plain' }, suspensions.map((s) => h('li', null, h('b', null, s.name ?? LEAGUE_NAMES[s.league] ?? s.league), ` : ${last(s)}.`))) : 'Elles n’ont pas été lues pour cette analyse.'),
    h('li', null, 'Les blessures ne sont lues nulle part : aucune source publique autorisée ne les donne. Seule la composition officielle révèle un absent. Pour les quatre sélections, les absences ne comptent qu’à travers les cotes du marché.'),
  ];
}

/** #methode */
export function renderMethod() {
  const { minOdd, maxOdd, minReturn } = longRange();
  const weights = sourceWeights();
  const engine = !weights ? 'Un moteur de calcul' : weights.marketAlone ? 'Un moteur de calcul qui part des cotes du marché, deux autres estimations pour les contrôler,' : 'Un moteur de calcul, trois estimations pondérées,';
  const maxHours = store.site?.features?.freshView?.maxHours ?? store.site?.evidence?.withBook?.maxHours;
  return h(
    'div',
    { class: 'page' },
    h('a', { class: 'back', href: '#fiabilite' }, '← Fiabilité'),
    h('section', { class: 'page-head' }, h('h1', null, 'Comment ça marche'), h('p', { class: 'lede' }, `${engine} et des règles fixes pour les sélections du jour. Rien n’est choisi à la main.`)),
    sourcesBlock(),
    coverageBlock(),
    block(
      'Comment la probabilité est calculée',
      h(
        'ol',
        null,
        item('Marché. ', 'Cotes moyennes de nombreux bookmakers, débarrassées de leur marge.'),
        item('Modèle statistique. ', 'Force d’attaque et de défense de chaque club, estimée sur les buts, les xG et les tirs cadrés, avec plus de poids aux matchs récents.'),
        item('Classement Elo. ', 'Un niveau par club, mis à jour après chaque match.'),
      ),
      weighing(weights),
      p('Les autres paris (score exact, buts par équipe, mi-temps…) n’ont pas de cote de référence. Un modèle de répartition des buts remplit la grille des scores, qui est ensuite recalée exactement sur ces deux probabilités, résultat et « plus de 2,5 buts ». Tous les marchés en sont tirés : ils sont donc cohérents entre eux.'),
      maxHours ? p(`Une cote lue juste avant le match complète la moyenne du marché, dans les ${fmt.int(maxHours)} heures avant le coup d’envoi seulement. Lue plus tôt, elle ne sert qu’à rendre l’estimation plus prudente. Chaque fiche de match dit d’où viennent ses probabilités.`) : null,
      p('Des corrections sont apprises de la même façon, uniquement sur des saisons antérieures aux matchs jugés. Le match nul est légèrement relevé, parce que toutes les sources le sous-estiment, ainsi que le « plus de 2,5 buts ». Les victoires par deux buts d’écart ou plus sont réduites, et les nuls 2-2 et 3-3 relevés aux dépens du 0-0, parce que les modèles de buts se trompent sur ces scores. Enfin, pour le pari mi-temps / fin de match, les retournements de situation sont relevés.'),
      p('La cote juste vaut 1 ÷ probabilité. La valeur vaut probabilité × cote Winamax − 1 : c’est ce que le pari rapporte en moyenne par euro misé sur la durée.'),
      p('Une valeur positive est recalculée avec les autres estimations disponibles, dont celle des seules cotes Winamax du moment. Si elle disparaît, la fiche du match l’affiche avec le signe ≈ : c’est une cote qui a bougé, pas un avantage. Les sélections et les classements du jour n’utilisent que la valeur prudente : une telle sélection n’entre donc jamais dans « Les meilleures valeurs », mais elle peut être retenue pour sa probabilité.'),
      p('Arbitre, météo, repos, enjeu, corners, cartons : chacun a été testé. La page ', h('a', { href: '#fiabilite' }, 'Fiabilité'), ' dit, paramètre par paramètre, ce qui a été mesuré et ce qui entre dans le calcul.'),
    ),
    block(
      'Les règles des quatre sélections',
      h(
        'ul',
        null,
        item('Confiance. ', 'La sélection la mieux classée du jour : indice de confiance (probabilité × accord entre le modèle et le marché × quantité de données), plus la moitié de la valeur de la cote. Probabilité d’au moins 60 %, cote d’au moins 1,30.'),
        item('Combiné. ', 'Deux ou trois sélections de matchs différents, chacune à 60 % ou plus et cotée entre 1,20 et 1,90. Le combiné le plus probable atteignant une cote de 2,00, sauf si celui déjà affiché reste presque aussi bon.'),
        item('Fun. ', 'Une cote entre 4 et 15, probabilité d’au moins 7 %, la valeur la moins défavorable.'),
        item('Pépite. ', `Pour le plaisir seulement : un pari simple coté de ${fmt.int(minOdd)} à ${fmt.int(maxOdd)}, celui qui fait perdre le moins en moyenne. Sa probabilité doit être confirmée par les saisons passées.${minReturn === null ? '' : ` Au-delà de ${fmt.int(-100 * minReturn)} centimes perdus par euro misé, il n’y en a pas.`} Elle est suivie à part dans le bilan.`),
        item('Une sélection affichée ne change pas pour un rien. ', 'Elle est gardée tant qu’elle respecte les règles, sauf si une autre est nettement meilleure. Le ticket le dit quand une autre passe devant de peu.'),
        item('La plus basse de nos estimations. ', 'Chaque probabilité est calculée de plusieurs façons : avec la moyenne du marché (parfois vieille de quelques jours), avec les seules cotes Winamax du moment, et avec les deux. Les sélections et les classements du jour affichent toujours la plus basse : un pourcentage peut donc y être un peu inférieur à celui de la fiche du match.'),
      ),
      h('h3', null, 'Garde-fous communs'),
      h(
        'ul',
        null,
        h('li', null, 'Pour Confiance, Combiné et Fun, la probabilité annoncée doit être confirmée par les tests, pour ce type de pari précis et à ce niveau de probabilité : au moins 300 cas sur les saisons passées, et une fréquence observée qui n’est pas inférieure de plus de 5 % (ou d’un point).'),
        h('li', null, 'Le match doit avoir une cote de référence du marché, à jour. Si les probabilités tirées des cotes Winamax (marge retirée) s’en écartent de plus de 4 points sur le résultat ou de plus de 5 points sur le plus/moins de 2,5 buts, ou si le fichier de référence n’a pas pu être rafraîchi depuis 48 heures, le match est écarté.'),
        h('li', null, 'Les cotes Winamax du match doivent avoir été lues sur sa page détaillée il y a moins de 30 minutes, ou moins de 3 heures si le match commence dans plus de 24 heures. Au-delà, ou si le 1N2 a bougé entre-temps, la page est relue ; si elle est illisible ou inaccessible, le match est écarté.'),
        h('li', null, 'Les pages des matchs retenus sont relues au moment de l’analyse si leur relevé a plus de 10 minutes, puis les sélections sont recalculées. Si cette relecture échoue, le relevé précédent est conservé et son heure réelle est indiquée sur la sélection.'),
        h('li', null, 'Aucun signalement sur le match : commencé, suspendu, marché atypique, club non reconnu, moins de 8 matchs de données.'),
        h('li', null, 'Huis clos, match délocalisé ou terrain neutre confirmés par vous, doute sur l’intégrité signalé par vous, ou cote anormale : le match est écarté des quatre sélections, et la page du jour le dit. Une interdiction de supporters visiteurs est seulement signalée : aucun effet n’a pu être mesuré.'),
        h('li', null, 'Pas de handicap pour l’équipe qui rend des buts dans Confiance, Combiné et Fun : ces probabilités restent surestimées.'),
      ),
      p('Aucun pari sur un joueur n’entre dans ces sélections ni dans le bilan : la page ', h('a', { href: '#joueurs' }, 'Joueurs'), ' sert à repérer des noms. Ses probabilités sont des estimations, et la valeur de ces cotes n’a jamais pu être testée.'),
      p('Si rien ne remplit les critères, la case reste vide. Le site ne suggère jamais de mise.'),
      h('h3', null, 'D’autres paris du jour'),
      p('Sous les quatre sélections, des listes montrent les autres paris les mieux classés, un seul par match, selon les mêmes règles ; leurs combinés n’ont aucun match en commun entre eux. C’est un classement du moment : il peut changer à chaque analyse, et ces paris ne sont pas enregistrés dans le bilan. La liste « Buteurs » est à part : elle ne donne nos estimations que là où nous avons assez de statistiques, de la plus forte probabilité de marquer à la plus faible. Un joueur absent de la composition lue sur Winamax, ou suspendu, n’y est pas proposé : il est nommé dessous, avec la raison.'),
    ),
    block(
      'Les limites à connaître',
      h(
        'ul',
        null,
        h('li', null, 'Le marché est la source la plus précise : seuls, le modèle statistique et l’Elo ne le battent pas.'),
        h('li', null, 'Les cotes Winamax contiennent une marge élevée : une valeur positive est rare, et aucune règle de pari testée n’est gagnante à la cote moyenne du marché.'),
        availabilityItems(),
        h('li', null, 'Ne sont pas lus non plus : les arrêtés des préfets, les sanctions de l’UEFA, les changements de stade. Rien d’affiché ne veut pas dire qu’il n’y a rien.'),
        h('li', null, 'Aucune source publique n’annonce les matchs truqués à l’avance. Une cote anormale écarte le match, elle ne prouve rien.'),
        h('li', null, 'Les cotes affichées sont celles du dernier relevé. Elles bougent : vérifiez-les sur Winamax.'),
        h('li', null, 'Une probabilité de 75 % échoue une fois sur quatre.'),
      ),
    ),
  );
}
