// Where to bet: the ranking of the sites licensed in France (#cotes) and the comparison shown on a match sheet.
// Only the 1N2 is compared, and only when the owner has given a key: everything here says so when it is not the case.

import { store } from './data.js';
import { h, fmt, fold, kpi, note, table, td, tdr } from './util.js';

const WHY = { stale: 'cote trop ancienne', margin: 'cote incohérente', contradicted: 'en désaccord avec les autres sites' };
const OUTCOMES = [['h', '1'], ['d', 'N'], ['a', '2']];

/** « Meilleures cotes » of a match sheet. */
export function booksFold(m) {
  const b = m.books;
  const feed = store.site?.features?.oddsFeed;
  const link = h('p', null, h('a', { class: 'textlink', href: '#cotes' }, 'Où parier : le classement des sites ›'));
  if (!b?.perBook?.length) {
    const why = m.booksText ?? (feed?.on ? 'Aucune cote d’un autre site pour ce match.' : 'Comparaison entre bookmakers éteinte : seules les cotes Winamax sont lues.');
    return fold('m-books', 'Meilleures cotes', [note(why), link]);
  }
  const several = b.compared >= 2;
  const row = (x) =>
    h('tr', null, td(x.name), OUTCOMES.map(([k]) => {
      const best = several && x.anj && x[k] === b.best?.[k]?.odd;
      return tdr(best ? h('span', { class: 'best', 'aria-label': `${fmt.odd(x[k])}, meilleure cote` }, fmt.odd(x[k])) : fmt.odd(x[k]));
    }), tdr(fmt.time(x.at), 'muted'));
  const anj = b.perBook.filter((x) => x.anj);
  const others = b.perBook.filter((x) => !x.anj);
  const c = b.consensus;
  return fold(
    'm-books',
    'Meilleures cotes',
    [
      note(several ? 'Résultat 1N2 seulement. Sur fond jaune : la meilleure cote parmi les sites agréés en France.' : 'Résultat 1N2 seulement. Un seul site agréé en France a pu être lu : il n’y a rien à comparer.'),
      h('div', { class: 'table-wrap' }, table(['Site', { r: '1' }, { r: 'N' }, { r: '2' }, { r: 'Relevé à' }], [anj.map(row), others.length ? h('tr', { class: 'sep' }, h('td', { colspan: 5 }, 'Non accessibles en France — pour comparaison')) : null, others.map(row)].flat().filter(Boolean), { cls: 'compact' })),
      c && c.n > 1 ? note(`Moyenne des ${fmt.int(c.n)} sites, marge retirée : victoire ${m.home} ${fmt.p(c.h, 0)}, nul ${fmt.p(c.d, 0)}, victoire ${m.away} ${fmt.p(c.a, 0)}.`) : null,
      b.excluded?.length ? note(`Non retenus : ${b.excluded.map((x) => `${x.name} (${WHY[x.why] ?? 'cote inutilisable'})`).join(', ')}.`) : null,
      note(`Cotes relevées à partir du ${fmt.stamp(b.readAt)}. Elles bougent : vérifiez-les sur le site.`),
      link,
    ],
    { hint: several ? `${fmt.int(b.compared)} sites comparés` : undefined },
  );
}

function howTo() {
  const code = (t) => h('code', null, t);
  return h(
    'section',
    { class: 'section' },
    h('h2', null, 'L’allumer, une fois pour toutes'),
    h(
      'ol',
      { class: 'card pad steps' },
      h('li', null, 'Créez vous-même une clé gratuite sur ', h('a', { href: 'https://the-odds-api.com', target: '_blank', rel: 'noopener noreferrer' }, 'the-odds-api.com ↗'), '.'),
      h('li', null, 'Collez-la, seule, dans le fichier ', code('data/secrets/odds-api-key.txt'), ' du dossier Foot Analyse.'),
      h('li', null, 'Relancez une analyse. Le classement apparaît ici après quelques jours de relevés.'),
    ),
    note('La formule gratuite donne 500 appels par mois. Pour les économiser, les autres sites ne sont lus que si une analyse est lancée dans les 4 heures avant un match, ou le matin avec ', code('--matin'), '.'),
  );
}

function ranking(r) {
  const rows = r?.rows ?? [];
  const hidden = r?.hidden ?? [];
  const least = r?.minMatches ? ` (moins de ${fmt.int(r.minMatches)} matchs)` : '';
  return h(
    'section',
    { class: 'section' },
    h('h2', null, 'Le classement des sites'),
    rows.length
      ? h('ol', { class: 'card ranks' }, rows.map((x, i) => h('li', null, h('span', { class: 'rank' }, i + 1), h('span', { class: 'row-main' }, h('b', null, x.name), h('span', null, `En moyenne ${fmt.pct(Math.abs(x.meanLoss), 1)} sous la meilleure cote · ${fmt.int(x.n)} matchs`)), h('span', { class: 'row-p' }, fmt.pct(x.bestShare), h('small', null, 'meilleure cote')))))
      : h('p', { class: 'card empty' }, 'Pas encore assez de comparaisons pour classer les sites.'),
    hidden.length ? note(`Pas assez de comparaisons${least} : ${hidden.map((x) => `${x.name} (${fmt.int(x.n)})`).join(', ')}.`) : null,
    rows.length ? note('Du plus proche au plus éloigné de la meilleure cote. Le pourcentage dit dans combien de cas le site a la meilleure cote, seul ou à égalité : le total peut dépasser 100 %.') : null,
  );
}

/** #cotes */
export function renderBooks() {
  const { site } = store;
  const feed = site.features?.oddsFeed;
  const src = site.sources?.oddsFeed;
  const league = new Map(store.matches.map((m) => [m.league, m.leagueName]));
  const comps = (src?.competitions ?? []).filter((c) => c.text);
  return h(
    'div',
    { class: 'page' },
    h('section', { class: 'page-head' }, h('h1', null, 'Où parier'), h('p', { class: 'lede' }, 'Pour un même pari, la cote change d’un site à l’autre. Prendre la meilleure réduit la perte moyenne ; cela ne rend pas un pari gagnant.')),
    feed?.on
      ? [
          feed.reason ? h('p', { class: 'notice' }, feed.reason) : null,
          ranking(site.bookRanking),
          h('div', { class: 'kpis' }, kpi('Dernier relevé', src?.readAt ? fmt.time(src.readAt) : '–', src?.readAt ? `le ${fmt.stamp(src.readAt)}` : 'aucun relevé pour l’instant'), kpi('Appels restants', fmt.int(feed.creditsLeft), feed.creditsLeft == null ? 'nombre pas encore connu' : 'ce mois-ci')),
          comps.length ? fold('c-when', 'Quand les cotes sont lues', h('ul', { class: 'plain' }, comps.map((c) => h('li', null, h('b', null, league.get(c.league) ?? c.league), ` : ${c.text}`)))) : null,
        ]
      : [h('p', { class: 'card empty' }, feed?.reason ?? 'Comparaison entre bookmakers non disponible dans cette analyse.'), howTo()],
    h('section', { class: 'section prose' }, h('h2', null, 'Ce qui est comparé'), h('p', null, 'Le résultat 1N2 seulement, sur les sites agréés en France. Les cotes des autres paris viennent toujours de Winamax. Quelques sites étrangers servent à repérer une cote fausse : ils ne sont pas accessibles en France et n’entrent pas dans le classement.')),
  );
}
