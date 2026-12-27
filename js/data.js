// Data of the site: six files written by the engine next to the page, and the view state.

export const FAMILY_ORDER = ['1X2', 'DC', 'DNB', 'OU', 'BTTS', 'TT', 'AH', 'AH-', 'AH+', 'CS', 'WTN', 'ROU', 'RBTTS', 'DCOU', 'DCBTTS', 'HT', 'HTOU', 'HTFT', 'EG', 'CSM', 'HTCS'];
/** The simple markets the daily selections mostly use. */
export const MAIN_FAMILIES = ['1X2', 'DC', 'OU', 'BTTS', 'TT'];

export const store = { site: null, matches: [], byId: new Map(), backtest: null, ledger: null, alerts: [], players: null, labels: {} };

/** What the visitor has chosen on the page. Plain JSON: it survives a reload of the page. */
export const ui = { day: null, rank: 'prob', list: 'confiance', open: {}, marketFamily: 'all', marketSort: 'market', pricedOnly: true, calFamily: '1X2' }; // calFamily: a group of the overview, or one exact selection key

let rerenderFn = () => {};
export const onRerender = (fn) => (rerenderFn = fn);
export const rerender = () => rerenderFn();

export const familyOf = (key) => key.slice(0, key.indexOf(':'));
export const familyName = (family) => store.labels[family] ?? family;
export const matchHash = (matchId) => `#match-${String(matchId).replace(/^wm-/, '')}`;
/** The same sheet, opened on « Buteurs et passeurs » (see app.js). In the address, so that it works in a new tab too. */
export const scorersHash = (matchId) => `${matchHash(matchId)}-buteurs`;

/** Bets priced long, as the engine defines them for the pépite. */
export const longRange = () => {
  const r = store.site?.days?.find((d) => d.picks?.rules?.pepite)?.picks.rules.pepite;
  return { minOdd: r?.minOdd ?? 15, maxOdd: r?.maxOdd ?? 50, minReturn: r?.minReturn ?? null };
};

/** What a source or the owner said about a match (supporters banned, closed doors…), without the « not checked » lines. */
export const contextItems = (m) => (m?.blocks?.context?.items ?? []).filter((i) => i.type !== 'unchecked');

/** Family under which calibration is measured: handicaps are split between the side giving goals and the side receiving them. */
export function calibrationFamily(key) {
  const family = familyOf(key);
  if (family !== 'AH') return family;
  const [, line, side] = key.split(':');
  return (side === 'H' ? Number(line) < 0 : Number(line) > 0) ? 'AH-' : 'AH+';
}

/** The two tables of the backtest: probabilities computed without, or with, a price read just before kick-off. */
const CALIBRATION_TABLES = { reference: 'calibrationByKey', withBook: 'calibrationByKeyWithBook' };

/** Bets on the result alone: a recent price may exist for them and not for the goals, on which every other bet depends. */
const RESULT_FAMILIES = ['1X2', 'DC', 'DNB'];
/** Name of the table that vouches for a bet of a match, null when nothing was measured (cups, niche leagues). */
function calibrationTableOf(m, key) {
  if (m.calibrationTables) return m.calibrationTables[RESULT_FAMILIES.includes(familyOf(key)) ? 'result' : 'goals'] ?? null;
  return m.calibrationTable !== undefined ? m.calibrationTable : m.cup || m.extra ? null : 'reference';
}

const read = new Intl.NumberFormat('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
/** A probability as the visitor reads it in a table of bets, rounded to 0.1 %: 0.0498 is displayed « 5,0 % » and stands for 0.05. */
export const displayed = (p) => Number(read.format(100 * p)) / 100;

/** Observed frequency, in the table of the backtest named by the match, of this exact kind of selection announced at about this probability. */
export function calibrationFor(key, p, table) {
  const bins = store.backtest?.[CALIBRATION_TABLES[table]]?.[key];
  if (!bins || !(p >= 0)) return null;
  const lo = Math.min(0.95, Math.floor(p * 20 + 1e-9) / 20);
  const b = bins.find((x) => Math.abs(x.lo - lo) < 1e-9);
  return b && b.n >= 30 ? b : null;
}

export function hydrateSelection(row, m) {
  if (!Array.isArray(row)) return row;
  const [key, label, p, push, pModel, odd, ev, fairOdd, evPrudent, pRefund] = row;
  const family = familyOf(key);
  const pCond = pRefund ?? p; // probability once refunds are set aside; equals p when there is no refund case
  return {
    key,
    family,
    market: familyName(family),
    label,
    p,
    push,
    pCond,
    pModel,
    fairOdd,
    odd,
    ev,
    evPrudent,
    calibration: calibrationFor(key, displayed(pCond), m && calibrationTableOf(m, key)), // the slice named beside a figure is the one this figure belongs to
  };
}

function hydrateMatch(m) {
  m.flags ??= [];
  m.selections = (m.selections ?? []).map((row) => hydrateSelection(row, m));
  if (m.scenario) {
    const byKey = new Map(m.selections.map((s) => [s.key, s]));
    const pick = (v) => (typeof v === 'string' ? byKey.get(v) ?? null : v);
    for (const k of ['result', 'doubleChance', 'goals', 'btts']) m.scenario[k] = pick(m.scenario[k]);
  }
  return m;
}

async function getJson(url) {
  try {
    const res = await fetch(url, { cache: 'no-store' });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

/** @returns {Promise<boolean>} whether an analysis is available */
export async function loadData() {
  const [site, matches, backtest, ledger, alerts, players] = await Promise.all(['site', 'matches', 'backtest', 'ledger', 'alerts', 'players'].map((name) => getJson(`data/${name}.json`)));
  store.site = site;
  store.backtest = backtest;
  store.ledger = ledger;
  store.alerts = Array.isArray(alerts) ? alerts : [];
  store.players = players; // written after the rest of the analysis: it may be missing, or say why it is empty
  store.labels = site?.familyLabels ?? {};
  store.matches = (matches ?? []).map(hydrateMatch);
  store.byId = new Map(store.matches.map((m) => [m.id, m]));
  return Boolean(site);
}

/** Status of the local engine, or null when the site is served as plain files. */
export const getStatus = () => getJson('api/status');
