// Sections of a match sheet that tell what surrounds the match and what is not in the daily selections.
// One function per section. A block with nothing to say gives one quiet line: the reason written by the engine.

import { contextItems, longRange } from './data.js';
import { h, fmt, fold, more, note, outLink, oddChip, evBadge, returnWords, table, td, tdr } from './util.js';

const NO_DATA = 'Non disponible dans cette analyse.';
const rank = (n) => (n === 1 ? '1er' : `${n}ᵉ`);
const plural = (n, word) => `${fmt.int(n)} ${word}${n > 1 ? 's' : ''}`;
const part = (title, ...content) => h('div', { class: 'part' }, h('h3', null, title), content);

// ---------- context of the match -------------------------------------------------------
function reports(c) {
  if (!c) return note('Contexte du match non lu dans cette analyse.');
  return [
    c.excludeFromPicks ? h('p', { class: 'notice' }, h('b', null, 'Match écarté de toutes les sélections. '), `Raison : ${(c.reasons ?? []).join(', ') || 'non précisée'}.`) : null,
    c.items?.length
      ? h('ul', { class: 'items' }, c.items.map((i) => h('li', null, h('span', { class: `badge${i.status === 'à vérifier' ? ' check' : ''}` }, i.status), h('span', null, `${i.label}. `, h('span', { class: 'sub' }, 'Source : ', outLink(i.url, i.source ?? 'non précisée'))))))
      : note('Rien de signalé pour ce match.'),
    c.coverage ? note(c.coverage) : null,
  ];
}

function referee(r) {
  if (!r?.available) return note(r?.reason ?? NO_DATA);
  return [h('p', null, h('b', null, r.name), h('span', { class: 'sub' }, ' · source : ', outLink(r.url, r.source ?? 'non précisée'))), note(r.note), r.use ? note(r.use) : null];
}

function weather(w) {
  if (!w) return note(NO_DATA);
  const effect = w.effect?.text;
  return [
    w.available
      ? [
          h('p', null, w.text),
          w.labels?.length ? h('p', null, w.labels.map((l) => h('span', { class: 'flag is-info' }, l))) : null,
          note(`Prévision pour les deux heures du match${w.venue ? `, ${w.venue}` : ''}${w.readAt ? `, lue le ${fmt.stamp(w.readAt)}` : ''}. ${w.attribution ?? ''}`),
        ]
      : note(w.reason ?? NO_DATA),
    w.notes?.map((n) => note(n)),
    // The verdict of the test is long: one tap further.
    effect ? (effect.length > 160 ? more('Ce que la météo change', note(effect)) : note(effect)) : null,
  ];
}

function standing(s) {
  const table = s.rank == null ? s.tableNote ?? 'Classement non disponible' : `${rank(s.rank)}${s.tied ? ' à égalité' : ''}, ${plural(s.points, 'point')} en ${plural(s.played, 'match')}`;
  const rest = s.restDays == null ? 'repos non connu' : s.firstOfSeason ? 'premier match de la saison' : `${plural(s.restDays, 'jour')} de repos`;
  return h('li', null, h('b', null, s.club), h('span', null, `${table} · ${rest}${s.matches14 == null ? '' : ` · ${plural(s.matches14, 'match')} sur les 14 derniers jours`}`), s.labels?.length ? h('span', { class: 'sub' }, s.labels.join(' · ')) : null);
}

function standings(f, w) {
  if (!f?.available) return note(f?.reason ?? NO_DATA);
  const own = [f.home, f.away].flatMap((s) => (s?.labels ?? []).map((l) => `${s.club} : ${l}`));
  const others = (f.labels ?? []).filter((l) => !own.includes(l)); // e.g. a gap of rest days
  const distance = w?.sameCity ? 'Les deux clubs sont de la même ville.' : w?.distanceKm != null ? `Distance entre les deux stades : ${fmt.int(w.distanceKm)} km.` : null;
  return [h('ul', { class: 'sides' }, [f.home, f.away].filter(Boolean).map(standing)), others.map((l) => note(`${l}.`)), distance ? note(distance) : null, more('Comment lire ces chiffres', f.notes?.map((n) => note(n)), f.use ? note(f.use) : null)];
}

export function contextFold(m) {
  const b = m.blocks;
  const c = b?.context;
  const reported = contextItems(m).length > 0; // a source that could not be read is told inside, it is not a warning about the match
  const warning = Boolean(c?.excludeFromPicks || reported || m.extra?.integrity);
  const profile = b?.facts?.profile;
  const hint = c?.excludeFromPicks ? 'match écarté' : reported ? 'à lire' : b?.referee?.available || b?.weather?.available ? 'arbitre, météo…' : null;
  // Its state belongs to the match: a warning opens it even when the visitor closed the one of another match.
  return fold(
    `m-context-${m.id}`,
    'Contexte du match',
    !b
      ? note(NO_DATA)
      : [
          m.extra?.integrity ? h('p', { class: 'notice' }, m.extra.integrity) : null,
          part('Signalements', reports(c)),
          // A cup or a niche league has none of the three: their reasons together, not three empty titles.
          m.cup || m.extra
            ? [b.referee?.reason, b.weather?.reason, b.facts?.reason].filter(Boolean).map((r) => note(r))
            : [part('Arbitre', referee(b.referee)), part('Météo', weather(b.weather)), part('Classement et repos', standings(b.facts, b.weather)), profile ? part(`Le championnat : ${m.leagueName}`, note(`${profile.text} Saisons ${fmt.season(profile.from)} à ${fmt.season(profile.to)}.`)) : null],
        ],
    { open: warning, hint },
  );
}

// ---------- corners and cards ----------------------------------------------------------
function countPart(title, unit, c, m, extra) {
  if (!c) return part(title, note(NO_DATA));
  return part(
    title,
    h('p', null, `${fmt.num(c.total, 1)} ${unit} attendus : ${m.home} ${fmt.num(c.home, 1)}, ${m.away} ${fmt.num(c.away, 1)}.`),
    h('div', { class: 'table-wrap' }, table(['Ligne', { r: 'Plus de' }, { r: 'Cote juste' }, { r: 'Moins de' }, { r: 'Cote juste' }], c.lines.map((l) => h('tr', null, td(fmt.num(l.line, 1)), tdr(fmt.p(l.over)), tdr(fmt.odd(l.fairOver), 'muted'), tdr(fmt.p(l.under)), tdr(fmt.odd(l.fairUnder), 'muted'))), { cls: 'compact' })),
    extra,
  );
}

export function countsFold(m) {
  const c = m.counts;
  const none = c?.reason ?? (m.cup || m.extra ? 'Corners et cartons : non disponibles pour cette compétition.' : NO_DATA);
  const ref = c?.cards?.referee;
  return fold(
    'm-counts',
    'Corners et cartons',
    !c?.corners && !c?.cards
      ? note(none)
      : [
          c.note ? h('p', { class: 'info' }, c.note) : null,
          countPart('Corners', 'corners', c.corners, m),
          countPart('Cartons', 'cartons', c.cards, m, [ref ? note(`Arbitre pris en compte : ${ref.name}, nombre de cartons multiplié par ${fmt.num(ref.factor)}.`) : null, c.cards?.note ? note(c.cards.note) : null]),
        ],
    { hint: 'pour information' },
  );
}

// ---------- long odds --------------------------------------------------------------------
/** A bet at long odds: what it is, then its probability, its fair price and what it costs on average. */
const longRow = ({ label, p, fairOdd, odd, words, past }) =>
  h('li', { class: 'lo' }, h('span', { class: 'lo-main' }, h('b', null, label), h('span', null, `${fmt.p(p)} · cote juste ${fmt.odd(fairOdd)}`), words ? h('span', null, words) : null, past ? h('span', { class: 'sub' }, past) : null), odd == null ? h('span', { class: 'oddchip sm is-none' }, '–') : oddChip(odd, null, 'sm'));

const LONG_SHOWN = 8;

function longBets(m) {
  const { minOdd, maxOdd } = longRange();
  const range = `${fmt.int(minOdd)} à ${fmt.int(maxOdd)}`;
  const list = m.selections.filter((s) => s.odd >= minOdd && s.odd <= maxOdd).sort((a, b) => (b.ev ?? -9) - (a.ev ?? -9) || b.p - a.p);
  if (!list.length) return note(`Aucun pari de ce match à une cote de ${range} dans les cotes relevées.`);
  const shown = list.slice(0, LONG_SHOWN);
  return [
    note(`Les ${shown.length > 1 ? `${shown.length} paris` : 'paris'} à une cote de ${range} qui font perdre le moins en moyenne${list.length > shown.length ? `, sur ${fmt.int(list.length)} ; les autres sont dans « Tous les paris »` : ''}. La pastille est la cote Winamax.`),
    h('ul', { class: 'los' }, shown.map((s) => longRow({ label: s.label, p: s.pCond, fairOdd: s.fairOdd, odd: s.odd, words: s.ev > 0.001 ? [evBadge(s.ev, 1, s.evPrudent), ` ${returnWords(s.ev, s.evPrudent)}`] : returnWords(s.ev) }))),
    note('Presque tous ces paris sont perdus. La pépite du jour utilise la plus basse de nos estimations : ses chiffres peuvent être un peu inférieurs à ceux-ci.'),
  ];
}

function penaltyGoals(pen) {
  if (!pen) return note(NO_DATA);
  if (!pen.available) return note(pen.reason ?? NO_DATA);
  return [
    h('ul', { class: 'los' }, pen.outcomes.map((o) => longRow({ label: o.label, p: o.p, fairOdd: o.fairOdd, odd: o.odd, words: o.text ? `${o.text.charAt(0).toLowerCase()}${o.text.slice(1).replace(/\.$/, '')}` : null, past: o.calibration?.text }))),
    pen.priceReason ? note(pen.priceReason) : pen.priceReadAt ? note(`Cotes Winamax relevées le ${fmt.stamp(pen.priceReadAt)}.`) : null,
    pen.basis ? note(pen.basis) : null,
    pen.note ? note(pen.note) : null,
  ];
}

export const longFold = (m) => fold('m-long', 'Grosses cotes', [part('Les cotes longues du match', longBets(m)), part('But sur penalty', penaltyGoals(m.blocks?.penalties))], { hint: 'pour le plaisir' });
