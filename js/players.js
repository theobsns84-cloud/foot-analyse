// Players: the page « Joueurs » (radar), the section « Buteurs et passeurs » of a match sheet, the scorers and the link of
// the first screen and what Fiabilité says about it. A probability or a return for a player is always announced as an estimate,
// once per section; the watch list never shows either of them.

import { store, matchHash, scorersHash } from './data.js';
import { h, figureRow, fmt, fold, more, note, oddChip, outLink, parisDay, reader, returnWords, table, td, tdr } from './util.js';
import { LEAGUE_NAMES } from './parameters.js';

const LABEL = 'estimation, valeur non testée';
/** Rows shown before « Voir les autres ». */
const SHOWN = 10;
const VOID_RULE = 'Le pari est remboursé si le joueur ne joue pas. S’il entre en cours de match, même quelques minutes, le pari compte.';

const plural = (n, one, many = `${one}s`) => `${fmt.int(n)} ${n > 1 ? many : one}`;
const dot = (s) => (/[.!?]$/.test(s) ? s : `${s}.`);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
/** A reason of the engine, a sentence of its own, once it follows a colon. */
const afterColon = (s) => (s.charAt(0).toLowerCase() + s.slice(1)).replace(/[.\s]+$/, '');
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

const flag = (text, cls = '') => h('span', { class: `flag${cls}` }, text);

/** In an eleven that Winamax published, official or announced: a forecast is no news. */
const startsForSure = (p) => p.lineupRole === 'starter' && ['officielle', 'annoncée'].includes(p.lineupCertainty);
/** What Winamax says of him: good news for a starter of a published eleven, plain text otherwise. Older data has the words alone: as before. */
function lineupMark(p) {
  if (!p.lineup) return null;
  if (p.lineupRole === undefined) return flag(p.lineup, p.lineup.startsWith('titulaire') ? ' is-info' : '');
  return flag(p.lineup, startsForSure(p) ? ' is-good' : ' is-plain');
}
const suspensionMark = (p) => (p.suspension?.text && p.suspension.text !== p.excluded ? flag(p.suspension.text) : null);
/** His place in the line-up, or why the tool does not propose him, then his suspension: one line each. */
const standing = (p) => [p.excluded ? flag(p.excluded) : lineupMark(p), suspensionMark(p)];

/** « A (cote 2,50), B (cote 3,10) : remplaçant · C (cote 4,00) : suspendu » : a reason that several players share is told once. */
function asideNote(players) {
  if (!players.length) return null;
  const by = new Map();
  for (const p of players) by.set(p.why ?? 'raison non précisée', [...(by.get(p.why ?? 'raison non précisée') ?? []), p]);
  return note(h('b', null, 'Non proposés : '), [...by].map(([why, list]) => `${list.map((p) => `${p.name}${p.odd == null ? '' : ` (cote ${fmt.odd(p.odd)})`}`).join(', ')} : ${afterColon(why)}`).join(' · '), '.');
}
const proposed = (list) => (list ?? []).filter((p) => !p.excluded);
/** The players of a team that are not proposed: those the engine names, then those it left in these lists. */
function asideOf(named, ...lists) {
  const out = [...(named ?? [])];
  for (const p of lists.flatMap((l) => l ?? [])) if (p.excluded && !out.some((x) => x.name === p.name)) out.push({ name: p.name, odd: p.odd, why: p.excluded });
  return out;
}

/**
 * The average return of a price in words, without repeating « en moyenne » on every row.
 * To the thousandth, as src/players/days.js does: 0.915 - 1 is not exactly -0.085, and the sheet would lose one centime.
 */
const perEuro = (r) => (r == null ? null : returnWords(Math.round((r - 1) * 1000) / 1000).replace(/^en moyenne, /, ''));

/** What goes with an estimate: its fair price, then what the price gives. The probability itself is in the figure columns. */
const estimate = (p) => (p.p == null ? [] : [p.fairOdd == null ? null : h('span', null, `Cote juste ${fmt.odd(p.fairOdd)}`), p.returnPerEuro == null ? null : h('span', null, cap(perEuro(p.returnPerEuro)))]);
/** The probability and the price of a player, as figureRow wants them. */
const figuresOf = (p) => ({ p: p.p, pCaption: 's’il joue', odd: p.odd, oddCaption: 'Winamax' });

/** The warning about a return above 1 is the same for every player: told once under the list, not on each row. */
const isAboveOne = (n) => /^Retour estimé supérieur à 1/.test(n);
/** An older analysis asks the reader to check: what it meant is said, not asked. */
const ABOVE_ONE = 'Retour estimé supérieur à 1 : le plus souvent, Winamax sait quelque chose que l’outil ignore (blessure, rôle, composition). Estimation jamais testée, pas une preuve de bonne cote.';
const aboveOne = (players) => {
  const text = players.flatMap((p) => p.notes ?? []).filter(isAboveOne).map((n) => (/vérifi/.test(n) ? ABOVE_ONE : n))[0] ?? (players.some((p) => p.returnPerEuro > 1) ? 'Retour estimé supérieur à 1 : estimation jamais testée, pas une preuve de bonne cote.' : null);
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
  return h('span', null, store.byId.has(`wm-${n.matchId}`) ? h('a', { href: matchHash(n.matchId) }, name) : name, when ? ` · ${when}` : null);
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

function fullRow(p) {
  const n = p.nextMatch;
  const c = p.calibration;
  const club = n?.[n.side] ?? p.club;
  // The official line-up has him: his probability is already the one of a starter.
  const start = p.lineupRole === 'starter' && p.lineupCertainty === 'officielle' ? '' : [p.pIfStarts == null ? null : `S’il débute : ${fmt.p(p.pIfStarts)}.`, p.pStart == null ? null : `Chance estimée qu’il débute : ${fmt.p(p.pStart)}.`].filter(Boolean).join(' ');
  const details = [
    p.regression ? note(p.regression) : null,
    start ? note(start) : null,
    p.basis ? note(h('b', null, 'Le calcul. '), dot(p.basis)) : null,
    c?.n ? note(`Dans les tests, sur ${fmt.int(c.n)} cas annoncés entre ${fmt.pct(c.lo)} et ${fmt.pct(c.hi)} : ${fmt.pct(c.observed, 1)} ont marqué.`) : null,
    p.assists > 0 ? note(`${plural(p.assists, 'passe décisive', 'passes décisives')} cette saison.`) : null,
    dated(leagueOf(p.league), p.asOf) ? note(dot(cap(dated(leagueOf(p.league), p.asOf))), p.priceReadAt ? ` Cote relevée le ${fmt.stamp(p.priceReadAt)}.` : null) : null,
  ].filter(Boolean);
  return figureRow({
    name: p.name,
    under: h('span', { class: 'goals' }, goalsIn(p), p.matches == null ? null : ` en ${plural(p.matches, 'match')}`),
    ...figuresOf(p),
    lines: [
      h('span', null, join(club, leagueName(p.league), p.penaltyGoals > 0 ? `dont ${plural(p.penaltyGoals, 'penalty', 'penaltys')}` : null)),
      p.longRunRate == null ? null : h('span', null, `Son rythme habituel : ${fmt.num(p.longRunRate)} but par match`),
      nextLine(n) ?? h('span', null, 'Prochain match pas encore dans l’analyse'),
      standing(p),
      p.excluded ? null : p.p == null ? h('span', null, p.reason || n ? noEstimate(p.reason ?? 'Raison non précisée') : 'Pas d’estimation sans match à venir.') : estimate(p),
      ownNotes(p).map((t) => h('span', { class: 'sub' }, t)),
    ],
    after: details.length ? more('Le détail', details) : null,
  });
}

/** Goals and matches of the club only: what other players did after the same start, never a probability for him. */
function watchRow(p, { finished = false } = {}) {
  const l = leagueOf(p.league);
  const b = p.band;
  return figureRow({
    name: p.name,
    under: h('span', { class: 'goals' }, goalsIn(p), p.clubMatches == null ? null : ` en ${plural(p.clubMatches, 'match')} de son club`),
    odd: p.odd,
    oddCaption: 'Winamax',
    lines: [
      h('span', null, join(p.club, leagueName(p.league), p.penaltyGoals > 0 ? `dont ${plural(p.penaltyGoals, 'penalty', 'penaltys')}` : null)),
      nextLine(p.nextMatch),
      standing(p),
      !finished && b?.hitRate != null ? h('span', null, `Après un tel début, d’autres ont marqué dans ${fmt.pct(b.hitRate)} des matchs suivants`) : null,
      h('span', { class: 'sub' }, join(dated(l) ? cap(dated(l)) : null)),
      (p.notes ?? []).map((t) => h('span', { class: 'sub' }, t)),
    ],
  });
}

function playerList(players, row) {
  const rest = players.slice(SHOWN);
  return h('div', null, h('ul', { class: 'los' }, players.slice(0, SHOWN).map((p) => row(p))), rest.length ? more(rest.length > 1 ? `Voir les ${rest.length} autres` : 'Voir le dernier', h('ul', { class: 'los' }, rest.map((p) => row(p)))) : null);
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
          h('p', { class: 'info' }, h('b', null, `${cap(store.players.label ?? r.label ?? LABEL)}. `), 'Le pourcentage est la chance de marquer si le joueur joue ; le chiffre à sa droite est la cote Winamax « buteur »', read ? `, relevée à partir du ${fmt.stamp(read)}` : null, '.'),
          playerList(list, fullRow),
          aboveOne(proposed(list)),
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
    h('ul', { class: 'card findings' }, [first, price, voidRule()].filter(Boolean).map((t) => h('li', null, t))),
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
  figureRow({
    name: p.name,
    under: join(seasonText(p.season, kind), p.penalty?.label),
    ...figuresOf(p),
    oddCaption: null, // told above the lists
    lines: [standing(p), estimate(p), [ownReason(p, told) && noEstimate(p.reason), ...ownNotes(p).filter((t) => !told.includes(t))].filter(Boolean).map((t) => h('span', { class: 'sub' }, t))],
  });

const andList = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} et ${names.at(-1)}` : names.join(''));
/** Why a row has no estimate, when nothing above nor on the row says it. */
const ownReason = (p, told) => (p.p == null && p.reason && p.reason !== p.suspension?.text && !told.includes(p.reason) ? p.reason : null);
/** The reasons that several rows of a list share: told once under it, with the names. */
function repeatedReasons(players, told) {
  const by = new Map();
  for (const p of players) {
    const reason = ownReason(p, told);
    if (reason) by.set(reason, [...(by.get(reason) ?? []), p.name]);
  }
  return [...by].filter(([, names]) => names.length > 1).map(([reason, names]) => ({ reason, names }));
}

/** Players that Winamax prices as short as those above, and that the tool cannot judge. */
function unjudged(list) {
  const by = new Map();
  for (const p of list ?? []) by.set(p.reason ?? 'raison non précisée', [...(by.get(p.reason ?? 'raison non précisée') ?? []), p]);
  return [...by].map(([reason, players]) => note(`Sans estimation : ${players.map((p) => `${p.name}${p.odd == null ? '' : ` (cote ${fmt.odd(p.odd)})`}`).join(', ')}. ${dot(reason)}`));
}

/** `told`: what was already said above, for the match or for the team. */
function market(list, kind, told) {
  const players = proposed(list.players);
  const reason = sharedReason(players);
  const above = [...told, reason];
  const repeated = repeatedReasons(players, above);
  return [
    reason && !told.includes(reason) ? note(noEstimate(reason)) : null,
    players.length ? h('ul', { class: 'los' }, players.map(matchRow(kind, [...above, ...repeated.map((r) => r.reason)]))) : null,
    repeated.map((r) => note(`Pas d’estimation pour ${andList(r.names)} : ${dot(afterColon(r.reason))}`)),
    unjudged(proposed(list.withoutProbability)),
  ];
}
const has = (list) => list?.players?.length > 0;
/** Someone to show in this list, or to name as not proposed. */
const holds = (list) => has(list) || list?.notProposed?.length > 0;

// ---------- the line-up of a match ---------------------------------------------------------
const LINEUP_HINTS = { officielle: 'composition officielle', annoncée: 'composition annoncée', probable: 'composition probable', incomplète: 'composition en cours de publication' };
const COMPLETE = ['officielle', 'annoncée', 'probable'];

/** The official line-up comes out about an hour before kick-off: a reading made later than that already waited for it. */
const OFFICIAL_MS = 60 * 60_000;
/** « à 13:00 », or « le 26 décembre à 13:00 » when the page was read another day than today; empty when it is not known. */
const readingTime = (iso) => (!iso ? '' : paris.format(new Date(iso)) === parisDay() ? `à ${fmt.time(iso)}` : `le ${fmt.stamp(iso)}`);
/** Why the page has no scorer to show although Winamax offers the bet, and when: null when it does, or never did. */
function scorerBetText(m) {
  const { scorerBet, readAt } = m.players;
  const why = { suspendu: 'était suspendu par Winamax', retiré: 'n’était plus sur la page de Winamax', 'non lu': 'n’a pas pu être lu sur la page de Winamax' }[scorerBet];
  return why ? `${readAt ? `${cap(readingTime(readAt))}, le` : 'Le'} pari « Buteur » ${why} : ses cotes manquent ici.` : null;
}

/** What was read of the line-up, when, what the tool does with it, and when the official one comes. */
function lineupText(m, teams) {
  const b = m.players;
  const at = b.readAt ? ` ${readingTime(b.readAt)}` : '';
  const read = at && `, lue${at}`;
  if (b.lineups === 'officielle') return `Composition officielle lue sur Winamax${at}. Les titulaires sont comptés comme titulaires ; les autres joueurs ne sont plus proposés.`;
  if (b.lineups === 'annoncée') return `Composition annoncée par Winamax${read}, sans la mention « officielle ». Les joueurs hors du onze de départ ne sont plus proposés ; les probabilités ne changent pas.`;
  // One team may be complete before the other: its players are then sorted out, and « nothing is drawn from it » would be false.
  const ready = b.lineups === 'incomplète' ? teams.find((t) => COMPLETE.includes(b.lineupTeams?.[t.side])) : null;
  const what = b.lineups === 'probable' ? `Composition probable selon Winamax${read} : une prévision, pas la composition officielle. Les joueurs qui n’y figurent pas ne sont pas proposés ; les probabilités ne changent pas.`
    : ready ? `Composition en cours de publication sur Winamax${at}. Seul le onze de ${ready.club} est complet (composition ${b.lineupTeams[ready.side]}) : ses joueurs qui n’y figurent pas ne sont pas proposés. Rien n’est encore tiré de l’autre équipe.`
      : b.lineups === 'incomplète' ? `Composition en cours de publication sur Winamax${at} : rien n’en est encore tiré.`
        : `Aucune composition publiée par Winamax${at}. Les probabilités tiennent compte du risque que le joueur ne débute pas.`;
  const lineups = store.site?.features?.lineups;
  const kickoff = Date.parse(b.kickoffUtc ?? m.kickoffUtc);
  const late = kickoff - Date.parse(b.readAt) < OFFICIAL_MS;
  // Once the match has started, nothing will be read again.
  const again = lineups?.refresh?.active && kickoff > reader.now();
  // Read too long before the match, a line-up that is not out proves nothing: only the matches read in the last 45 minutes count (`late`).
  const seen = lineups?.seen?.find((x) => x.league === m.league);
  return [
    what,
    late ? 'Elle sort d’habitude environ une heure avant le coup d’envoi ; à cette lecture, elle n’était pas encore publiée.'
      : again ? 'La composition officielle sort environ une heure avant le coup d’envoi : l’outil la relira à ce moment-là.'
        : 'La composition officielle sort environ une heure avant le coup d’envoi ; cette analyse a été faite avant.',
    seen?.late >= 2 && seen.before === 0 ? `Dans ce championnat, Winamax ne l’a encore jamais publiée avant le coup d’envoi sur les ${fmt.int(seen.late)} matchs lus dans les 45 dernières minutes.` : null,
  ].filter(Boolean).join(' ');
}

/** Words of the fold and sentence. An analysis made before the tool read the line-ups does not have `lineupTeams`: nothing more than its state is said. */
function lineupState(m, teams) {
  const { lineups, lineupTeams } = m.players;
  if (lineupTeams !== undefined || (lineups !== 'probable' && lineups in LINEUP_HINTS)) return { hint: LINEUP_HINTS[lineups] ?? 'composition pas encore publiée', text: lineupText(m, teams) };
  return lineups === 'probable' ? { hint: LINEUP_HINTS.probable, text: 'Composition probable selon Winamax, non confirmée.' } : { hint: 'composition non connue', text: 'Composition non connue au moment de l’analyse.' };
}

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
  const teams = [['home', m.home], ['away', m.away]].filter(([k]) => b[k]).map(([k, club]) => ({ ...b[k], side: k, club: b[k].club ?? club, reason: b[k].reason ?? sharedReason([...proposed(b[k].scorers?.players), ...proposed(b[k].assists?.players)]), aside: asideOf(b[k].notProposed, b[k].scorers?.players, b[k].scorers?.withoutProbability) }));
  const warning = (k) => b.warnings?.find((w) => w.market === k)?.text ?? null;
  const all = proposed(teams.flatMap((t) => [...(t.scorers?.players ?? []), ...(t.assists?.players ?? [])]));
  const estimated = all.some((p) => p.p != null);
  const told = [...new Set([b.oldPrice, ...sharedNotes(all)].filter(Boolean))];
  const shared = teams.length === 2 && teams[0].reason === teams[1].reason ? teams[0].reason : null;
  const perTeam = (key, kind) => teams.filter((t) => holds(t[key])).map((t) => [h('h3', null, t.club), market(t[key], kind, [...told, t.reason]), asideNote(asideOf(t[key].notProposed, t[key].players, t[key].withoutProbability))]);
  // The word alone: the kind of line-up is in the title of the fold. Once for the club when it is true of everybody named.
  const role = (p) => p.lineup?.replace(/ \(.*/, '') ?? null;
  const about = (p, alone) => [p.goals > 0 ? `${plural(p.goals, 'but')} ainsi cette saison` : null, alone ? role(p) : null].filter(Boolean).join(', ');
  const names = (club, list) => {
    const shared = list.length > 1 && role(list[0]) && list.every((p) => role(p) === role(list[0]));
    return note(h('b', null, `${club}${shared ? `, ${role(list[0]).split(' ').map((w) => `${w}s`).join(' ')}` : ''} : `), list.map((p) => `${p.name} ${fmt.odd(p.odd)}${about(p, !shared) && ` (${about(p, !shared)})`}`).join(', '), '.');
  };
  const prices = (key) => teams.filter((t) => t[key]?.length).map((t) => [
    proposed(t[key]).length ? names(t.club, proposed(t[key])) : note(h('b', null, t.club)),
    asideNote(asideOf([], t[key])),
  ]);
  const special = [['header', 'But de la tête'], ['freeKick', 'But sur coup franc direct']].filter(([k]) => teams.some((t) => t[k]?.length));
  const lineup = lineupState(m, teams);
  const scorerBet = scorerBetText(m);
  return make(
    [
      estimated ? h('p', { class: 'info' }, h('b', null, `${cap(b.label ?? LABEL)}. `), 'Le pourcentage est la chance de marquer si le joueur joue ; le chiffre à sa droite est la cote Winamax.') : null,
      told.length ? h('p', { class: 'notice' }, told.map(dot).join(' ')) : null,
      scorerBet ? h('p', { class: 'notice' }, scorerBet) : null,
      shared ? note(`Pas d’estimation pour ce match. ${dot(shared)} Voici seulement les cotes les plus basses de Winamax.`) : null,
      teams.map((t) =>
        h(
          'div',
          { class: 'part' },
          h('h3', null, `Buteurs — ${t.club}`),
          t.reason && !shared ? note(`${noEstimate(t.reason)}${proposed(t.scorers?.players).length ? ' Voici seulement les cotes les plus basses de Winamax.' : ''}`) : null,
          has(t.scorers) ? market(t.scorers, 'goal', [...told, t.reason]) : t.aside.length ? null : note('Pas de cote de buteur pour cette équipe.'),
          asideNote(t.aside),
          t.toCheck?.length ? note(`Noms à vérifier : ${t.toCheck.map((x) => `${x.name} (peut-être ${x.suggestion})`).join(', ')}.`) : null,
        ),
      ),
      aboveOne(all),
      warning('scorer') ? note(warning('scorer')) : null,
      teams.some((t) => holds(t.assists)) ? more('Passeurs', estimated && teams.some((t) => proposed(t.assists?.players).some((p) => p.p != null)) ? note('Ici, le pourcentage est la chance de faire une passe décisive.') : null, perTeam('assists', 'assist'), warning('assist') ? note(warning('assist')) : null) : null,
      special.length ? more('De la tête, sur coup franc', special.map(([k, title]) => [h('h3', null, title), warning(k) ? note(warning(k)) : null, prices(k)])) : null,
      h(
        'div',
        { class: 'part' },
        h('h3', null, 'Avant de parier'),
        note(lineup.text),
        note(voidRule()),
        b.guarantee ? note(h('b', null, `${b.guarantee.name}. `), b.guarantee.note) : null,
        note(b.readAt ? `Cotes relevées le ${fmt.stamp(b.readAt)}. ` : null, b.stats ? `${dot(b.stats.attribution ?? b.stats.source ?? 'Source des statistiques non précisée')}${statsRead(teams, b.stats, teams.length > 0 && teams.every((t) => !t.asOf && b[t.side].reason))}` : null, b.goalsSource === 'page Winamax' ? ' Buts attendus de chaque équipe : ceux de la page Winamax.' : null),
      ),
    ],
    lineup.hint,
  );
}

// ---------- first screen -----------------------------------------------------------------
const placeText = (x) => `${x.matchLabel} · ${fmt.time(x.kickoffUtc)}`;
const place = (x) => h('span', { class: 'row-match' }, placeText(x));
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

/** His line-up on a row of the first screen; it is said when none was out. Older data has nothing to say here. */
function rowStanding(x) {
  const said = [lineupMark(x), suspensionMark(x)].filter(Boolean);
  if (!said.length && x.lineupRole === null) said.push(flag('composition pas encore publiée', ' is-plain'));
  return said.length ? h('span', { class: 'row-more' }, said) : null;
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
    h('span', { class: 'row-odd' }, oddChip(x.odd), x.fairOdd == null ? null : h('small', null, `juste ${fmt.odd(x.fairOdd)}`)),
    h('span', { class: 'row-more' }, h('span', { class: 'row-match' }, ownMatch(x), ` · ${fmt.time(x.kickoffUtc)}`), s?.goals == null ? null : ` · ${seasonText(s)}`),
    h('span', { class: 'row-more' }, marks(x), x.returnPerEuro > 1 ? `${cap(perEuro(x.returnPerEuro))}.` : x.returnText),
    rowStanding(x),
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
    oddChip(x.odd),
    marks(x) ? h('span', { class: 'row-more' }, marks(x)) : null,
    rowStanding(x),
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

/** The players who had their place in one of the two lists, but for the line-up or a suspension: never left out silently. */
function excludedBlock(players) {
  if (!players?.length) return null;
  return [
    h('h3', null, 'Écartés par l’outil'),
    h('ul', { class: 'plain' }, players.map((x) => h('li', null, h('b', null, x.name), `${x.team ? ` (${x.team})` : ''}${x.odd == null ? '' : `, cote ${fmt.odd(x.odd)}`} : ${dot(afterColon(x.why ?? 'raison non précisée'))}`))),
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
    scorers.length ? note('Le pourcentage est la chance de marquer si le joueur joue, le chiffre à sa droite la cote Winamax ; dessous, notre cote juste.') : null,
    [d.partial, d.floorNote].filter(Boolean).map((t) => note(t)),
    notes.common,
    alsoEstimatedBlock(d.alsoEstimated, marks, scorers.length > 0),
    covered(d) ? note(covered(d)) : null,
    pricedOnlyBlock(d.pricedOnly, marks),
    h('h3', null, 'En forme, sans estimation'),
    inForm.length ? note('Classés par nombre de buts par match de leur club, deux par match au plus. Leurs buts et la cote Winamax, rien de plus : aucune probabilité ne dit si le prix est bon.') : null,
    inForm.length ? h('div', { class: 'card rows' }, inForm.map((x) => inFormRow(x, marks, formNotes.own))) : empty(d.reasons?.inForm ?? 'Aucun joueur à montrer ici ce jour-là.'),
    formNotes.common,
    excludedBlock(d.excluded),
    setAsideBlock(d.setAside, marks),
    read ? note(`Cotes${[...scorers, ...inForm].some((x) => x.lineupRole !== undefined) ? ' et compositions' : ''} relevées à partir du ${fmt.stamp(read)}.`) : null,
    note(voidRule()),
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
              h('ul', { class: 'los' }, streaks.map((s) => figureRow({ name: cap(s.definition ?? s.label ?? 'série'), under: join(s.set, s.players == null ? null : plural(s.players, 'joueur')), lines: h('span', null, `Au même rythme : ${fmt.pct(s.implied)} · ${NEXT_MATCHES[s.role] ?? 'observé ensuite'} : `, h('b', null, fmt.pct(s.observed))) }))),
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
