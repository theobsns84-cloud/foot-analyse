// Players: the page « Joueurs » (radar), the section « Buteurs et passeurs » of a match sheet, the scorers and the link of
// the first screen and what Fiabilité says about it. A probability or a return for a player is always announced as an estimate,
// once per section; the watch list never shows either of them.

import { store, matchHash, scorersHash } from './data.js';
import { h, fmt, fold, more, note, oddChip, outLink, returnWords, table, td, tdr } from './util.js';
import { LEAGUE_NAMES } from './parameters.js';

const LABEL = 'estimation, valeur non testée';
/** Rows shown before « Voir les autres ». */
const SHOWN = 10;
const VOID_RULE = 'Le pari est remboursé si le joueur ne joue pas. S’il entre en cours de match, même quelques minutes, le pari compte.';
const LINEUP_RULE = 'La composition n’est pas connue le matin : vérifiez que le joueur débute avant de parier.';

const plural = (n, one, many = `${one}s`) => `${fmt.int(n)} ${n > 1 ? many : one}`;
const dot = (s) => (/[.!?]$/.test(s) ? s : `${s}.`);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const paris = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris' });
const day = (iso) => fmt.dayShort(iso.length > 10 ? paris.format(new Date(iso)) : iso).replace(/^\S+ /, ''); // « 21 déc. »
const join = (...parts) => parts.flat().filter(Boolean).join(' · ');

const radar = () => store.players?.radar ?? null;
const isMain = (p) => Object.hasOwn(LEAGUE_NAMES, p.league ?? '');

// ---------- measured facts -------------------------------------------------------------
/** Every ready sentence of a fact, whatever the way its cases are grouped. */
function texts(x) {
  if (typeof x === 'string') return [x];
  if (!x || typeof x !== 'object') return [];
  if (!Array.isArray(x) && typeof x.text === 'string') return [x.text];
  return Object.values(x).filter((v) => v && typeof v === 'object').flatMap(texts);
}
/** The measured cases of a fact: the objects that hold all these figures. */
function cases(x, ...fields) {
  if (!x || typeof x !== 'object') return [];
  if (fields.every((f) => Number.isFinite(x[f]))) return [x];
  return Object.values(x).flatMap((v) => cases(v, ...fields));
}
/** The sentences of the radar are the plainest; those of the measures cover for them. */
const streakTexts = () => (radar()?.notes?.length ? radar().notes : texts(store.players?.facts?.hotStreaks));
const voidRule = () => texts(store.players?.facts?.voidRule)[0] ?? VOID_RULE;

// ---------- pieces of a row --------------------------------------------------------------
const goalsIn = (p) => (p.goals == null ? null : plural(p.goals, 'but'));

/** A mark that asks for attention when Winamax does not expect him to start. */
const lineupMark = (l) => (l ? h('span', { class: `flag${l.startsWith('titulaire') ? ' is-info' : ''}` }, l) : null);

/**
 * The average return of a price in words, without repeating « en moyenne » on every row.
 * To the thousandth, as src/players/days.js does: 0.915 - 1 is not exactly -0.085, and the sheet would lose one centime.
 */
const perEuro = (r) => (r == null ? null : returnWords(Math.round((r - 1) * 1000) / 1000).replace(/^en moyenne, /, ''));

function estimate(p) {
  if (p.p == null) return null;
  return h('span', null, h('b', { class: 'pl-p' }, fmt.p(p.p)), ' s’il joue', p.fairOdd == null ? null : ` · cote juste ${fmt.odd(p.fairOdd)}`, p.returnPerEuro == null ? null : h('span', { class: 'pl-return' }, cap(perEuro(p.returnPerEuro))));
}

/** The warning about a return above 1 is the same for every player: told once under the list, not on each row. */
const isAboveOne = (n) => /^Retour estimé supérieur à 1/.test(n);
const aboveOne = (players) => {
  const text = players.flatMap((p) => p.notes ?? []).find(isAboveOne) ?? (players.some((p) => p.returnPerEuro > 1) ? 'Retour estimé supérieur à 1 : estimation jamais testée, pas une preuve de bonne cote.' : null);
  return text ? h('p', { class: 'notice' }, h('b', null, 'Prix au-dessus de notre cote juste. '), `${dot(text)} Ce n’est pas un conseil de pari.`) : null;
};
const ownNotes = (p) => (p.notes ?? []).filter((n) => !isAboveOne(n));

const noEstimate = (reason) => `Pas d’estimation. ${dot(reason)}`;
/** The reason that all these players share for having no estimate, else null: told once above them. */
function sharedReason(players) {
  const reason = players[0]?.reason;
  return reason && players.every((p) => p.p == null && p.reason === reason) ? reason : null;
}

/** Why no price of this match gives a return (page too old…): when every estimated player says the same, told once above them. */
function sharedNotes(players) {
  const priced = players.filter((p) => p.p != null && p.odd != null);
  if (priced.length < 2 || priced.some((p) => p.returnPerEuro != null)) return [];
  return ownNotes(priced[0]).filter((n) => priced.every((p) => p.notes?.includes(n)));
}

function nextLine(n) {
  if (!n?.home || !n.away) return null;
  const when = n.kickoffUtc ? `${n.day ? fmt.dayShort(n.day) : day(n.kickoffUtc)} ${fmt.time(n.kickoffUtc)}` : n.day ? fmt.dayShort(n.day) : null;
  const name = `${n.home} – ${n.away}`;
  return h('span', null, store.byId.has(`wm-${n.matchId}`) ? h('a', { class: 'pl-match', href: matchHash(n.matchId) }, name) : name, when ? ` · ${when}` : null);
}

// ---------- the page ---------------------------------------------------------------------
const leagueOf = (code) => radar()?.leagues?.find((l) => l.league === code) ?? null;
const leagueName = (code) => leagueOf(code)?.name ?? LEAGUE_NAMES[code] ?? code ?? 'championnat non précisé';

/**
 * The date of the figures. The date of a Wikipedia page is only its last edit: it never replaces those of the figures.
 * `readAt`: when the page of the player's own club was read, better than the oldest reading of his league.
 */
function dated(l, readAt) {
  if (!l) return null;
  const wiki = /^wikip/i.test(l.source ?? '');
  if (!wiki) return l.dataDate ? `chiffres au ${day(l.dataDate)}` : readAt ?? l.asOf ? `chiffres lus le ${day(readAt ?? l.asOf)}` : null;
  if (l.scorersDate && l.scorersDate === l.dataDate) return `chiffres au ${day(l.scorersDate)}`;
  const parts = [l.scorersDate ? `buts au ${day(l.scorersDate)}` : 'buts non datés', l.dataDate ? `classement au ${day(l.dataDate)}` : null];
  if (!l.scorersDate && !l.dataDate) return l.asOf ? `page modifiée le ${day(l.asOf)}, buts non datés` : 'chiffres non datés';
  return parts.filter(Boolean).join(', ');
}

function playerRow(p, { figure, lines, details }) {
  return h(
    'li',
    { class: 'lo pl' },
    h('span', { class: `lo-main${p.odd == null ? ' pl-more' : ''}` }, h('b', { class: 'pl-name' }, p.name), figure ? h('span', { class: 'pl-goals' }, figure) : null),
    p.odd == null ? null : oddChip(p.odd, 'Winamax', 'pl-odd'),
    h('span', { class: 'lo-main pl-more' }, lines),
    details,
  );
}

function fullRow(p) {
  const n = p.nextMatch;
  const c = p.calibration;
  const club = n?.[n.side] ?? p.club;
  const start = [p.pIfStarts == null ? null : `S’il débute : ${fmt.p(p.pIfStarts)}.`, p.pStart == null ? null : `Chance estimée qu’il débute : ${fmt.p(p.pStart)}.`].filter(Boolean).join(' ');
  const details = [
    p.regression ? note(p.regression) : null,
    start ? note(start) : null,
    p.basis ? note(h('b', null, 'Le calcul. '), dot(p.basis)) : null,
    c?.n ? note(`Dans les tests, sur ${fmt.int(c.n)} cas annoncés entre ${fmt.pct(c.lo)} et ${fmt.pct(c.hi)} : ${fmt.pct(c.observed, 1)} ont marqué.`) : null,
    p.assists > 0 ? note(`${plural(p.assists, 'passe décisive', 'passes décisives')} cette saison.`) : null,
    dated(leagueOf(p.league), p.asOf) ? note(dot(cap(dated(leagueOf(p.league), p.asOf))), p.priceReadAt ? ` Cote relevée le ${fmt.stamp(p.priceReadAt)}.` : null) : null,
  ].filter(Boolean);
  return playerRow(p, {
    figure: [goalsIn(p), p.matches == null ? null : ` en ${plural(p.matches, 'match')}`],
    lines: [
      h('span', null, join(club, leagueName(p.league), p.penaltyGoals > 0 ? `dont ${plural(p.penaltyGoals, 'penalty', 'penaltys')}` : null)),
      p.longRunRate == null ? null : h('span', null, `Son rythme habituel : ${fmt.num(p.longRunRate)} but par match`),
      nextLine(n) ?? h('span', null, 'Prochain match pas encore dans l’analyse'),
      p.lineup ? h('span', null, lineupMark(p.lineup)) : null,
      estimate(p) ?? h('span', null, p.reason || n ? noEstimate(p.reason ?? 'Raison non précisée') : 'Pas d’estimation sans match à venir.'),
      ownNotes(p).map((t) => h('span', { class: 'sub' }, t)),
    ],
    details: details.length ? more('Le détail', details) : null,
  });
}

/** Goals and matches of the club only: what other players did after the same start, never a probability for him. */
function watchRow(p, { finished = false } = {}) {
  const l = leagueOf(p.league);
  const b = p.band;
  return playerRow(p, {
    figure: [goalsIn(p), p.clubMatches == null ? null : [` en ${plural(p.clubMatches, 'match')}`, h('small', null, ' de son club')]],
    lines: [
      h('span', null, join(p.club, leagueName(p.league), p.penaltyGoals > 0 ? `dont ${plural(p.penaltyGoals, 'penalty', 'penaltys')}` : null)),
      nextLine(p.nextMatch),
      !finished && b?.hitRate != null ? h('span', null, `Après un tel début, d’autres ont marqué dans ${fmt.pct(b.hitRate)} des matchs suivants`) : null,
      h('span', { class: 'sub' }, join(dated(l) ? cap(dated(l)) : null)),
      (p.notes ?? []).map((t) => h('span', { class: 'sub' }, t)),
    ],
  });
}

function playerList(players, row) {
  const rest = players.slice(SHOWN);
  return h('div', { class: 'card pls' }, h('ul', { class: 'los' }, players.slice(0, SHOWN).map((p) => row(p))), rest.length ? more(rest.length > 1 ? `Voir les ${rest.length} autres` : 'Voir le dernier', h('ul', { class: 'los' }, rest.map((p) => row(p)))) : null);
}

function hotSection(r) {
  const list = r.full ?? [];
  const leagues = (r.leagues ?? []).filter((l) => l.level === 'complet');
  const covered = leagues.map((l) => `${l.name}${l.coverage?.clubs > l.coverage?.clubsRead ? ` (${fmt.int(l.coverage.clubsRead)} clubs lus sur ${fmt.int(l.coverage.clubs)})` : ''}`).join(', ');
  const t = r.thresholds;
  const read = list.map((p) => p.priceReadAt).filter(Boolean).sort()[0];
  return h(
    'section',
    { class: 'section' },
    h('h2', null, 'En forme'),
    note(t?.fullRate ? `Au moins ${fmt.num(t.fullRate, 1)} but par match joué cette saison, sur ${fmt.int(t.fullMinMatches)} matchs ou plus. ` : null, covered ? `Championnats aux statistiques complètes : ${covered}.` : null),
    list.length
      ? [
          h('p', { class: 'info' }, h('b', null, `${cap(store.players.label ?? r.label ?? LABEL)}. `), 'Le pourcentage est la chance de marquer si le joueur joue ; la pastille est la cote Winamax « buteur »', read ? `, relevée à partir du ${fmt.stamp(read)}` : null, '.'),
          playerList(list, fullRow),
          aboveOne(list),
          [...new Set(leagues.flatMap((l) => l.notes ?? []))].map((n) => note(n)),
        ]
      : h('p', { class: 'card empty' }, leagues.length ? 'Aucun joueur à ce rythme en ce moment.' : 'Aucun championnat aux statistiques complètes dans cette analyse.'),
  );
}

/** What the engine says against the figures of the leagues of these players, once per sentence. The general rule is in the introduction. */
function leagueNotes(list) {
  const by = new Map();
  for (const code of new Set(list.map((p) => p.league))) for (const n of leagueOf(code)?.notes ?? []) if (!n.startsWith('Seuls les buts')) by.set(n, [...(by.get(n) ?? []), leagueName(code)]);
  return [...by].map(([n, names]) => note(h('b', null, `${names.join(', ')} : `), n));
}

function watchSection(title, list, empty, intro) {
  if (!list.length && !empty) return null;
  return h('section', { class: 'section' }, h('h2', null, title), list.length ? [note(watchThreshold(), intro), leagueNotes(list), playerList(list, watchRow)] : h('p', { class: 'card empty' }, empty));
}

function watchThreshold() {
  const t = radar()?.thresholds;
  return t?.watchRate && t.watchMinMatches ? `Au moins ${fmt.num(t.watchRate)} but par match du club, sur ${fmt.int(t.watchMinMatches)} matchs ou plus. ` : null;
}

const ABSENCES = 'Ces sources donnent les matchs du club, pas ceux que le joueur a vraiment joués : ses absences comptent comme des matchs sans but. Il n’y a donc ni probabilité ni retour ici.';

function factsBox() {
  const [first, ...others] = streakTexts();
  const price = texts(store.players?.facts?.returnsByPrice)[0];
  return h(
    'section',
    { class: 'section' },
    h('h2', null, 'Ce que disent les chiffres'),
    h('ul', { class: 'card findings' }, [first, price, LINEUP_RULE, voidRule()].filter(Boolean).map((t) => h('li', null, t))),
    others.length ? more('Les autres séries mesurées', others.map((t) => note(t))) : null,
  );
}

/** Leagues without a usable source, once each: the engine lists them in one or two places. */
function uncovered() {
  const out = new Map();
  const add = (code, name, reason) => code && !out.has(code) && out.set(code, { name: name ?? LEAGUE_NAMES[code] ?? code, reason });
  for (const x of store.players?.hidden ?? []) add(x.league, x.name, x.reason);
  for (const [code, reason] of Object.entries(store.players?.unavailable ?? {})) add(code, null, reason);
  for (const x of store.site?.features?.players?.coverage?.off ?? []) add(x.code, null, x.reason);
  return [...out.values()];
}

function sourcesSection(r) {
  const none = uncovered();
  const leagues = r?.leagues ?? [];
  // A league already listed without statistics says why there: here, only the readings that were expected and failed.
  const told = new Set(none.map((x) => x.reason));
  const failed = (store.players?.statuses ?? []).filter((s) => s.ok === false && !told.has(s.error));
  const credits = [...new Set(leagues.map((l) => l.attribution).filter(Boolean))];
  return h(
    'section',
    { class: 'section' },
    h('h2', null, 'Les sources'),
    none.length
      ? h('div', null, note(`Sans statistiques de joueurs : ${none.map((x) => x.name).join(', ')}.`), more('Pourquoi', h('ul', { class: 'plain' }, none.map((x) => h('li', null, h('b', null, x.name), x.reason ? ` : ${dot(x.reason)}` : ' : raison non précisée.')))))
      : null,
    failed.length ? note(`Lectures incomplètes : ${failed.map((s) => `${s.source}${s.league && leagueName(s.league) !== s.source ? ` (${leagueName(s.league)})` : ''}${s.error ? `, ${s.error}` : ''}`).join(' ; ')}.`) : null,
    leagues.length
      ? fold('j-sources', 'Championnat par championnat, avec les dates', [
          h('ul', { class: 'plain' }, leagues.map((l) => h('li', null, h('b', null, l.name), l.country ? ` (${l.country})` : '', ' : ', outLink(l.url, l.source ?? 'source non précisée'), dot(dated(l) ? `, ${dated(l)}` : ''), l.level === 'complet' ? null : (l.notes ?? []).filter((n) => !n.startsWith('Seuls les buts')).map((n) => ` ${n}`)))),
          credits.map((c) => note(dot(c))),
          r.thresholds?.note ? note(r.thresholds.note) : null,
        ], { hint: plural(leagues.length, 'championnat') })
      : null,
  );
}

/**
 * #joueurs
 * @param {Element|null} [root] element to fill; like every page, the content is also returned
 */
export function renderPlayers(root = null) {
  const r = radar();
  const watch = r?.watch ?? [];
  const old = r?.old ?? [];
  const page = h(
    'div',
    { class: 'page' },
    h('section', { class: 'page-head' }, h('h1', null, 'Joueurs'), r ? h('p', { class: 'lede' }, 'Ceux qui marquent beaucoup en ce moment, avec leurs vrais chiffres. Une liste pour repérer des noms, pas des paris conseillés.') : null),
    r
      ? [
          hotSection(r),
          watchSection('Petits championnats — à surveiller', watch.filter((p) => !isMain(p)), 'Aucun joueur de petit championnat à ce rythme en ce moment.', `${ABSENCES} Les sources ne citent que les meilleurs buteurs de chaque championnat : un joueur moins connu peut manquer.`),
          watchSection('Championnats principaux — à surveiller', watch.filter(isMain), null, ABSENCES),
          old.length ? fold('j-old', 'Saison terminée', [note('Pour mémoire : ces championnats ne jouent plus. Une forme ancienne ne dit rien du prochain match.'), h('ul', { class: 'los' }, old.map((p) => watchRow(p, { finished: true })))], { hint: plural(old.length, 'joueur') }) : null,
          factsBox(),
          sourcesSection(r),
        ]
      : note(store.players?.reason ? `${cap(dot(store.players.reason))} Le reste de l’analyse n’est pas touché.` : 'Les statistiques des joueurs arrivent avec la prochaine analyse.'),
  );
  root?.replaceChildren(page);
  return page;
}

// ---------- match sheet ------------------------------------------------------------------
/** « 3 buts en 13 matchs » : what the season says, for goals or for assists. */
function seasonText(s, kind) {
  const n = s?.[kind === 'assist' ? 'assists' : 'goals'];
  if (n == null) return null;
  return `${kind === 'assist' ? plural(n, 'passe décisive', 'passes décisives') : plural(n, 'but')}${s.matches == null ? '' : ` en ${plural(s.matches, 'match')}`}`;
}

const matchRow = (kind, told) => (p) =>
  h(
    'li',
    { class: 'lo' },
    h('span', { class: 'lo-main' }, h('b', null, p.name), [seasonText(p.season, kind), p.penalty?.label].some(Boolean) ? h('span', null, join(seasonText(p.season, kind), p.penalty?.label)) : null, p.lineup ? h('span', null, lineupMark(p.lineup)) : null, estimate(p), [p.p == null && p.reason && !told.includes(p.reason) ? noEstimate(p.reason) : null, ...ownNotes(p).filter((t) => !told.includes(t))].filter(Boolean).map((t) => h('span', { class: 'sub' }, t))),
    p.odd == null ? h('span', { class: 'oddchip sm is-none' }, '–') : oddChip(p.odd, null, 'sm'),
  );

/** Players that Winamax prices as short as those above, and that the tool cannot judge. */
function unjudged(list) {
  const by = new Map();
  for (const p of list ?? []) by.set(p.reason ?? 'raison non précisée', [...(by.get(p.reason ?? 'raison non précisée') ?? []), p]);
  return [...by].map(([reason, players]) => note(`Sans estimation : ${players.map((p) => `${p.name}${p.odd == null ? '' : ` (cote ${fmt.odd(p.odd)})`}`).join(', ')}. ${dot(reason)}`));
}

/** `told`: what was already said above, for the match or for the team. */
function market(list, kind, told) {
  const reason = sharedReason(list.players);
  return [reason && !told.includes(reason) ? note(noEstimate(reason)) : null, h('ul', { class: 'los' }, list.players.map(matchRow(kind, [...told, reason]))), unjudged(list.withoutProbability)];
}
const has = (list) => list?.players?.length > 0;

/**
 * When the statistics were read: per club when the two pages were not read together.
 * A source with the key `scorersDate` (Wikipedia) dates its goals, or says that it does not: its `asOf` is the last edit of the
 * page, never told as a reading. Nothing either when no page of the two clubs was read: `unread`.
 */
function statsRead(teams, stats, unread) {
  if (stats.scorersDate !== undefined) return stats.scorersDate ? ` Buts arrêtés au ${fmt.dayMonth(stats.scorersDate)}.` : ' Buts non datés.';
  if (unread) return '';
  const at = teams.map((t) => t.asOf ?? null);
  const said = at.filter(Boolean).map((x) => fmt.stamp(x));
  if (said.length < 2 || new Set(said).size === 1) return said.length || stats.asOf ? ` Lues le ${said[0] ?? fmt.stamp(stats.asOf)}.` : '';
  return ` Lues ${teams.map((t) => `le ${fmt.stamp(t.asOf)} pour ${t.club}`).join(', ')}.`;
}

/** Section « Buteurs et passeurs » of a match sheet, right after « Contexte du match ». */
export function playersFold(m) {
  const b = m.players;
  const make = (content, hint) => fold('m-players', 'Buteurs et passeurs', content, { hint });
  if (!b || b.none) return make(note(cap(dot(b?.reason ?? store.players?.reason ?? 'Pas de cotes de joueurs pour ce match dans cette analyse.'))));
  const teams = [['home', m.home], ['away', m.away]].filter(([k]) => b[k]).map(([k, club]) => ({ ...b[k], side: k, club: b[k].club ?? club, reason: b[k].reason ?? sharedReason([...(b[k].scorers?.players ?? []), ...(b[k].assists?.players ?? [])]) }));
  const warning = (k) => b.warnings?.find((w) => w.market === k)?.text ?? null;
  const all = teams.flatMap((t) => [...(t.scorers?.players ?? []), ...(t.assists?.players ?? [])]);
  const estimated = all.some((p) => p.p != null);
  const told = [...new Set([b.oldPrice, ...sharedNotes(all)].filter(Boolean))];
  const shared = teams.length === 2 && teams[0].reason === teams[1].reason ? teams[0].reason : null;
  const perTeam = (key, kind) => teams.filter((t) => has(t[key])).map((t) => [h('h3', null, t.club), market(t[key], kind, [...told, t.reason])]);
  const prices = (key) => teams.filter((t) => t[key]?.length).map((t) => note(h('b', null, `${t.club} : `), t[key].map((p) => `${p.name} ${fmt.odd(p.odd)}${p.goals > 0 ? ` (${plural(p.goals, 'but')} ainsi cette saison)` : ''}`).join(', '), '.'));
  const special = [['header', 'But de la tête'], ['freeKick', 'But sur coup franc direct']].filter(([k]) => teams.some((t) => t[k]?.length));
  const probable = b.lineups === 'probable';
  return make(
    [
      estimated ? h('p', { class: 'info' }, h('b', null, `${cap(b.label ?? LABEL)}. `), 'Le pourcentage est la chance de marquer si le joueur joue ; la pastille est la cote Winamax.') : null,
      told.length ? h('p', { class: 'notice' }, told.map(dot).join(' ')) : null,
      shared ? note(`Pas d’estimation pour ce match. ${dot(shared)} Voici seulement les cotes les plus basses de Winamax.`) : null,
      teams.map((t) =>
        h(
          'div',
          { class: 'part' },
          h('h3', null, `Buteurs — ${t.club}`),
          t.reason && !shared ? note(`${noEstimate(t.reason)} Voici seulement les cotes les plus basses de Winamax.`) : null,
          has(t.scorers) ? market(t.scorers, 'goal', [...told, t.reason]) : note('Pas de cote de buteur pour cette équipe.'),
          t.toCheck?.length ? note(`Noms à vérifier : ${t.toCheck.map((x) => `${x.name} (peut-être ${x.suggestion})`).join(', ')}.`) : null,
        ),
      ),
      aboveOne(all),
      warning('scorer') ? note(warning('scorer')) : null,
      teams.some((t) => has(t.assists)) ? more('Passeurs', estimated && teams.some((t) => t.assists?.players?.some((p) => p.p != null)) ? note('Ici, le pourcentage est la chance de faire une passe décisive.') : null, perTeam('assists', 'assist'), warning('assist') ? note(warning('assist')) : null) : null,
      special.length ? more('De la tête, sur coup franc', special.map(([k, title]) => [h('h3', null, title), warning(k) ? note(warning(k)) : null, prices(k)])) : null,
      h(
        'div',
        { class: 'part' },
        h('h3', null, 'Avant de parier'),
        note(probable ? h('b', null, 'Composition probable selon Winamax, non confirmée. ') : null, warning(null) ?? `Composition non connue. ${LINEUP_RULE}`),
        note(voidRule()),
        b.guarantee ? note(h('b', null, `${b.guarantee.name}. `), b.guarantee.note) : null,
        note(b.readAt ? `Cotes relevées le ${fmt.stamp(b.readAt)}. ` : null, b.stats ? `${dot(b.stats.attribution ?? b.stats.source ?? 'Source des statistiques non précisée')}${statsRead(teams, b.stats, teams.length > 0 && teams.every((t) => !t.asOf && b[t.side].reason))}` : null, b.goalsSource === 'page Winamax' ? ' Buts attendus de chaque équipe : ceux de la page Winamax.' : null),
      ),
    ],
    probable ? 'composition probable' : 'composition non connue',
  );
}

// ---------- first screen -----------------------------------------------------------------
const placeText = (x) => `${x.matchLabel} · ${fmt.time(x.kickoffUtc)}`;
const place = (x) => h('span', null, placeText(x));
/** Matches named before « Voir les autres ». */
const MATCHES_SHOWN = 6;

/** Notes of the rows of a list: those of a single player stay on his row, the others are told once under the list, with the names unless it is true of all. */
function splitNotes(rows) {
  const by = new Map();
  for (const x of rows) for (const n of new Set(ownNotes(x))) by.set(n, [...(by.get(n) ?? []), x.name]);
  return {
    own: (x) => ownNotes(x).filter((n) => by.get(n).length === 1).map((n) => h('span', { class: 'row-more' }, n)),
    common: [...by].filter(([, names]) => names.length > 1).map(([n, names]) => note(h('b', null, names.length === rows.length ? 'Pour tous ces joueurs : ' : `${names.join(', ')} : `), n)),
  };
}

/** The match of a scorer, his own team in bold; the team apart when the label of the match does not hold it. */
function ownMatch(x) {
  const [home, ...rest] = x.matchLabel.split(' - ');
  const away = rest.join(' - ');
  if (x.team !== home && x.team !== away) return [x.team ? `${x.team} · ` : null, x.matchLabel];
  return x.team === home ? [h('b', null, home), ` - ${away}`] : [`${home} - `, h('b', null, away)];
}

/** Four short lines on a phone. The caution on a price above our fair odd is in the box over the list: here, the figure only. */
function scorerRow(x, marks, own) {
  const s = x.season;
  return h(
    'a',
    { class: 'row', href: scorersHash(x.matchId) },
    h('span', { class: 'row-main' }, h('b', null, x.name), h('span', { class: 'row-label' }, cap(x.returnLabel ?? LABEL))),
    h('span', { class: 'row-p' }, fmt.p(x.p), h('small', null, 's’il joue')),
    h('span', { class: 'row-odd' }, oddChip(x.odd, null, 'sm'), x.fairOdd == null ? null : h('small', null, `juste ${fmt.odd(x.fairOdd)}`)),
    h('span', { class: 'row-more' }, ownMatch(x), ` · ${fmt.time(x.kickoffUtc)}`, s?.goals == null ? null : ` · ${seasonText(s)}`),
    h('span', { class: 'row-more' }, marks(x), x.returnPerEuro > 1 ? `${cap(perEuro(x.returnPerEuro))}.` : x.returnText),
    own(x),
  );
}

/** The date of the source is told as on the page Joueurs: that of a Wikipedia page is not the one of its figures. */
function inFormRow(x, marks, own) {
  const known = (radar()?.watch ?? []).find((w) => w.name === x.name && matchHash(w.nextMatch?.matchId) === matchHash(x.matchId));
  const when = known ? dated(leagueOf(known.league)) : null;
  return h(
    'a',
    { class: 'row', href: scorersHash(x.matchId) },
    h('span', { class: 'row-main' }, h('b', null, x.name), h('span', null, join(x.goals == null ? null : `${goalsIn(x)}${x.clubMatches == null ? '' : ` en ${plural(x.clubMatches, 'match')} de son club`}`, x.team)), place(x), when ? h('span', null, cap(when)) : null),
    h('span', { class: 'row-p' }, h('small', null, 'sans estimation')),
    oddChip(x.odd, null, 'sm'),
    marks(x) ? h('span', { class: 'row-more' }, marks(x)) : null,
    own(x),
  );
}

/** Championships with estimates, from the state of the sources when the day does not say it. */
function covered(d) {
  if (d.coverageText) return d.coverageText;
  const full = store.site?.features?.players?.coverage?.full;
  return full?.length ? `Championnats avec estimations : ${full.map(leagueName).join(', ')}.` : null;
}

/** Matches named in the order of the data, each opening its sheet on its scorers. `after`: what follows the link of a match. */
function matchLinks(matches, marks, after = () => null) {
  const links = (list) => h('ul', { class: 'plinks' }, list.map((x) => h('li', null, h('a', { class: 'plink', href: scorersHash(x.matchId) }, placeText(x)), after(x), marks(x))));
  const rest = matches.slice(MATCHES_SHOWN);
  return [links(matches.slice(0, MATCHES_SHOWN)), rest.length ? more(rest.length > 1 ? `Voir les ${rest.length} autres matchs` : 'Voir le dernier match', links(rest)) : null];
}

/** The matches whose estimates are on their sheet only: none of their scorers entered the list. */
function alsoEstimatedBlock(matches, marks, others) {
  if (!matches?.length) return null;
  return h('div', null, note(h('b', null, `${others ? 'D’autres' : 'Des'} estimations sont sur la fiche de :`)), matchLinks(matches, marks));
}

/** The matches whose scorer prices come without any estimate of ours. */
function pricedOnlyBlock(matches, marks) {
  if (!matches?.length) return null;
  return [
    h('h3', null, 'Cotes de buteur sans estimation'),
    note('Nous n’avons pas de statistiques de joueurs suffisantes pour ces matchs : les cotes de buteur de Winamax sont sur leur fiche, sans estimation de notre part.'),
    matchLinks(matches, marks),
  ];
}

/** The matches that have scorers or prices, but that no list takes: why, for each. */
function setAsideBlock(matches, marks) {
  if (!matches?.length) return null;
  return h('div', null, note(h('b', null, 'Matchs écartés des listes :')), matchLinks(matches, marks, (x) => (x.reason ? h('span', { class: 'sub' }, `(${x.reason})`) : null)));
}

/**
 * « Buteurs du jour », null when the players were not read for that day. Never part of the selections nor of the track record.
 * @param {(row: object) => Element[]|null} marks what the visitor must know of the match of a row
 */
export function scorersOfDay(ymd, marks) {
  const d = store.players?.days?.find?.((x) => x.day === ymd);
  if (!d) return null;
  const scorers = d.scorers ?? [];
  const inForm = d.inForm ?? [];
  const [notes, formNotes] = [splitNotes(scorers), splitNotes(inForm)];
  const price = texts(store.players?.facts?.returnsByPrice)[0]?.split(/(?<=\.) /)[0];
  const read = [...scorers, ...inForm].map((x) => store.byId.get(x.matchId)?.players?.readAt).filter(Boolean).sort()[0];
  // Older data came ordered by return: the order is told only when it is the one on screen.
  const ordered = scorers.length > 1 && scorers.every((x, i) => i === 0 || x.p <= scorers[i - 1].p);
  const empty = (text) => h('p', { class: 'card empty' }, text);
  return [
    note(h('b', null, 'Des estimations, dont la valeur n’a jamais été testée. '), 'Ces paris n’entrent ni dans les sélections du haut, ni dans le bilan.', ordered ? ' Classés du plus probable au moins probable, selon notre estimation : deux par match et huit par jour au plus.' : null),
    price ? note(price) : null,
    scorers.length ? aboveOne(scorers) : null,
    scorers.length ? h('div', { class: 'card rows' }, scorers.map((x) => scorerRow(x, marks, notes.own))) : empty(d.reasons?.scorers ?? 'Aucun buteur avec une estimation ce jour-là.'),
    scorers.length ? note('Le pourcentage est la chance de marquer si le joueur joue, la pastille la cote Winamax ; dessous, notre cote juste.') : null,
    [d.partial, d.floorNote].filter(Boolean).map((t) => note(t)),
    notes.common,
    alsoEstimatedBlock(d.alsoEstimated, marks, scorers.length > 0),
    covered(d) ? note(covered(d)) : null,
    pricedOnlyBlock(d.pricedOnly, marks),
    h('h3', null, 'En forme, sans estimation'),
    inForm.length ? note('Classés par nombre de buts par match de leur club, deux par match au plus. Leurs buts et la cote Winamax, rien de plus : aucune probabilité ne dit si le prix est bon.') : null,
    inForm.length ? h('div', { class: 'card rows' }, inForm.map((x) => inFormRow(x, marks, formNotes.own))) : empty(d.reasons?.inForm ?? 'Aucun joueur à montrer ici ce jour-là.'),
    formNotes.common,
    setAsideBlock(d.setAside, marks),
    read ? note(`Cotes relevées à partir du ${fmt.stamp(read)}.`) : null,
    note(`${LINEUP_RULE} ${voidRule()}`),
  ];
}

/** Quiet line under the bets of the day. A player is never one of them. */
export function playersLink() {
  const r = radar();
  const hot = r?.full?.length ?? 0;
  const watch = r?.watch?.length ?? 0;
  if (!hot && !watch) return null;
  return h('a', { class: 'textlink', href: '#joueurs' }, hot ? `Joueurs en forme : ${fmt.int(hot)} à voir${watch ? `, ${fmt.int(watch)} à surveiller` : ''} ›` : `Joueurs à surveiller : ${fmt.int(watch)} ›`);
}

// ---------- reliability ------------------------------------------------------------------
/** Which of the matches after a streak were counted: the starts only, or every match the player took part in. */
const NEXT_MATCHES = { titulaire: 'observé dans ses titularisations suivantes', 'titulaire ou remplaçant': 'observé dans ses matchs joués ensuite' };

/** What was measured about players, and what could not be. */
export function playersFinding() {
  const f = store.players?.facts;
  const calibration = f?.calibration;
  const goal = calibration?.goal ?? calibration?.scorer ?? calibration;
  const announced = (c) => c.said ?? c.announced;
  const bins = [...cases(goal, 'lo', 'hi', 'n', 'said', 'observed'), ...cases(goal, 'lo', 'hi', 'n', 'announced', 'observed')];
  const streaks = cases(f?.hotStreaks, 'implied', 'observed');
  const prices = f?.returnsByPrice;
  const scorer = prices?.scorer ?? prices?.markets?.scorer ?? prices;
  const bands = cases(scorer, 'lo', 'returnPerEuro');
  const part = (title, ...c) => (c.flat(Infinity).some(Boolean) ? h('div', { class: 'part' }, h('h3', null, title), c) : null);
  const wrap = (...t) => h('div', { class: 'table-wrap' }, table(...t, { cls: 'compact' }));
  const title = 'Paris sur les joueurs';
  if (!f || ![bins, streaks, bands].some((x) => x.length) && !texts(f).length) return fold('r-players', title, note('Les mesures sur les joueurs arrivent avec la prochaine analyse.'));
  return fold(
    'r-players',
    title,
    [
      part('Les probabilités de buteur', texts(calibration).slice(0, 1).map((t) => note(t)), bins.length ? wrap(['Tranche', { r: 'Annoncé' }, { r: 'Observé' }, { r: 'Cas' }], bins.map((c) => h('tr', null, td(`${fmt.pct(c.lo)} – ${fmt.pct(Math.min(1, c.hi))}`), tdr(fmt.pct(announced(c), 1)), tdr(fmt.pct(c.observed, 1)), tdr(fmt.int(c.n))))) : null, texts(calibration).slice(1).map((t) => note(t))),
      part(
        'Les grandes séries retombent',
        streaks.length
          ? [
              h('ul', { class: 'los' }, streaks.map((s) => h('li', { class: 'lo' }, h('span', { class: 'lo-main' }, h('b', null, cap(s.definition ?? s.label ?? 'série')), h('span', null, join(s.set, s.players == null ? null : plural(s.players, 'joueur'))), h('span', null, `Au même rythme : ${fmt.pct(s.implied)} · ${NEXT_MATCHES[s.role] ?? 'observé ensuite'} : `, h('b', null, fmt.pct(s.observed))))))),
              note('« Observé » : part de ces matchs où le joueur a marqué (ou fait une passe décisive, pour les séries de passes), comparée à ce que donnerait le rythme de sa série s’il durait. Une ligne « titularisations » ne compte pas les matchs où il est entré en cours de jeu.'),
            ]
          : streakTexts().map((t) => note(t)),
      ),
      part(
        'Ce que rendent les cotes de buteur',
        texts(prices).slice(0, 1).map((t) => note(t)),
        bands.length ? wrap(['Cote Winamax', { r: 'Rendu par euro' }, { r: 'Joueurs' }], bands.map((x) => h('tr', null, td(x.lo <= 1 && x.hi != null ? `moins de ${fmt.num(x.hi, 1)}` : x.hi == null ? `plus de ${fmt.num(x.lo, 1)}` : `${fmt.num(x.lo, 1)} à ${fmt.num(x.hi, 1)}`), tdr(`${fmt.num(x.returnPerEuro)} €`), tdr(fmt.int(x.players ?? x.n ?? null))))) : null,
      ),
      part('Ce qui n’est pas testé', note('Aucun historique des cotes de joueurs n’existe. Un retour par euro affiché pour un joueur reste donc une estimation, jamais vérifiée. L’outil enregistre maintenant ces cotes à chaque analyse pour pouvoir le tester plus tard.')),
    ],
    { hint: 'buteurs, séries, prix' },
  );
}
