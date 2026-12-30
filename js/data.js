// Data of the site: six files written by the engine next to the page (a seventh vouches for them), and the view state.
// On the real site, the last complete set of the six is kept for the days without network (see loadData).

import { canStore } from './pwa.js';

export const FAMILY_ORDER = ['1X2', 'DC', 'DNB', 'OU', 'BTTS', 'TT', 'AH', 'AH-', 'AH+', 'CS', 'WTN', 'ROU', 'RBTTS', 'DCOU', 'DCBTTS', 'HT', 'HTOU', 'HTFT', 'EG', 'CSM', 'HTCS'];
/** The simple markets the daily selections mostly use. */
export const MAIN_FAMILIES = ['1X2', 'DC', 'OU', 'BTTS', 'TT'];

export const store = { site: null, matches: [], byId: new Map(), backtest: null, ledger: null, alerts: [], players: null, labels: {}, complete: false, missing: [], mixed: false, offline: false, offlineSince: null, updating: false, behind: false };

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

/** When this version of the site was written: the line-ups may have been read again after the analysis. Tells which of two is the newer. */
export const versionOf = (site) => site?.updatedAt ?? site?.generatedAt;

async function getJson(url) {
  try {
    const res = await fetch(url, { cache: 'no-store' });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

const FILES = ['site', 'matches', 'backtest', 'ledger', 'alerts', 'players'];
/** Written by the build with the six: their sizes and hashes. */
const PROOF = 'set';
const addressOf = (name) => `data/${name}.json`;

/** A file that has not arrived whole after this long is given up. */
const LIMIT_MS = 20_000;
/** A publication, or the cache of the host, is between two analyses: time left to it before the second and last reading. */
const RETRY_MS = 1500;
/** Replaced by the tests. */
export const clock = { start: (fn, ms) => setTimeout(fn, ms), stop: (id) => clearTimeout(id) };

/** One file of the analysis: its value and its text. Null when it did not arrive whole and in time. */
async function ask(name) {
  const giveUp = typeof AbortController === 'function' ? new AbortController() : null;
  let timer;
  const late = new Promise((done) => {
    timer = clock.start(() => {
      done(null);
      giveUp?.abort();
    }, LIMIT_MS);
  });
  const receive = async () => {
    const res = await fetch(addressOf(name), { cache: 'no-store', ...(giveUp ? { signal: giveUp.signal } : {}) });
    if (!res.ok) return null;
    const body = await res.text();
    return { value: JSON.parse(body), body };
  };
  try {
    return await Promise.race([receive(), late]);
  } catch {
    return null;
  } finally {
    clock.stop(timer);
  }
}

/** The sizes and hashes of the six, or null when the build wrote none (older site) or when they cannot be read. */
function proofOf(answer) {
  const files = answer?.value?.files;
  return files && FILES.every((name) => Number.isInteger(files[`${name}.json`]?.bytes)) ? files : null;
}

/** Is this text the file that the build described? The hash is compared where the browser can compute it. */
async function sameFile(body, { bytes, sha256 }) {
  const data = new TextEncoder().encode(body);
  if (data.length !== bytes) return false;
  if (typeof sha256 !== 'string') return true;
  let digest;
  try {
    digest = await globalThis.crypto.subtle.digest('SHA-256', data);
  } catch {
    return true; // no hash outside https: the size alone
  }
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('') === sha256;
}

/**
 * The six files as the network gives them, null for each one missing. When `set.json` came too, a file that is not the one it
 * describes belongs to another analysis: everything is read once more, and what still does not match counts as missing.
 * `mixed` says that this happened.
 */
async function fromNetwork() {
  let proof = null;
  for (let last = false; ; last = true) {
    const [set, ...files] = await Promise.all([PROOF, ...FILES].map(ask));
    proof = proofOf(set) ?? proof; // once files were seen to disagree, only a proof can clear them
    if (!proof) return { files, mixed: false };
    const good = await Promise.all(files.map((f, i) => !f || sameFile(f.body, proof[`${FILES[i]}.json`])));
    if (good.every(Boolean)) return { files, mixed: false };
    if (last) return { files: files.map((f, i) => (good[i] ? f : null)), mixed: true };
    await new Promise((done) => clock.start(done, RETRY_MS));
  }
}

// ---------- the stored set: the six files of ONE analysis, or nothing ----------------------
export const DATA_CACHE = 'foot-analyse-data-v1';
/** Written last, removed first: a set without it was cut half-way and does not count. Holds the date of the set (versionOf). */
export const MARKER = 'data/.complete';
/** Every file of a set carries the same name of set, so that two windows writing at once can never pass for one analysis. */
const SET_HEADER = 'x-foot-set';

let writing = Promise.resolve();
/** Resolves when the storing under way, if any, is over. It never delays the page. */
export const stored = () => writing;

function storeSet(files) {
  const version = versionOf(files[0].value);
  const headers = { 'content-type': 'application/json; charset=utf-8', [SET_HEADER]: `${version} ${files.map((f) => f.body.length).join(' ')}` };
  writing = writing.then(async () => {
    try {
      const cache = await caches.open(DATA_CACHE);
      // The cache of the host may give the analysis before the one already kept.
      if (Date.parse(version) < Date.parse((await wholeSet(cache))?.version)) return;
      await cache.delete(MARKER);
      await Promise.all(FILES.map((name, i) => cache.put(addressOf(name), new Response(files[i].body, { headers }))));
      await cache.put(MARKER, new Response(version, { headers }));
    } catch {
      // no room, or storage refused: no stored set, the site works without it
    }
  });
}

/** The answers of the stored set, or null when there is none, or when one of them does not belong to the same analysis. */
async function wholeSet(cache) {
  const marker = await cache.match(MARKER);
  if (!marker) return null;
  const name = marker.headers.get(SET_HEADER);
  const answers = await Promise.all(FILES.map((file) => cache.match(addressOf(file))));
  return answers.every((res) => res && res.headers.get(SET_HEADER) === name) ? { answers, version: await marker.text() } : null;
}

/** The stored set and the date of its analysis, or null. */
async function storedSet() {
  await writing;
  try {
    const set = await wholeSet(await caches.open(DATA_CACHE));
    if (!set) return null;
    const values = await Promise.all(set.answers.map((res) => res.json()));
    return versionOf(values[0]) === set.version ? { values, generatedAt: values[0].generatedAt } : null;
  } catch {
    return null;
  }
}

/**
 * Reads the analysis: from the network, or, when any of the six files is missing or belongs to
 * another analysis, all six from the stored set, which
 * `store.offline` and `store.offlineSince` then say. Never some of each. Without a stored set, what is missing is null, and
 * `store.mixed` says when it is so because two analyses were being served: a moment later, the reading may be whole.
 * `store.updating` says that the stored set is shown for that same reason, or because the host still serves an older analysis than
 * the stored one (`store.behind`): the network is there.
 * @returns {Promise<boolean>} whether an analysis is available
 */
export async function loadData() {
  const keep = canStore();
  const { files, mixed } = await fromNetwork();
  if (!files[0]?.value) files[0] = null; // an analysis without its first file is none
  const whole = files.every(Boolean);
  const kept = keep ? await storedSet() : null;
  const behind = whole && Date.parse(versionOf(kept?.values[0])) > Date.parse(versionOf(files[0].value));
  const old = !whole || behind ? kept : null;
  if (whole && !behind && keep && typeof files[0].value.generatedAt === 'string') storeSet(files);
  const [site, matches, backtest, ledger, alerts, players] = old?.values ?? files.map((f) => f?.value ?? null);
  store.complete = whole || Boolean(old);
  store.missing = old ? [] : FILES.filter((_, i) => !files[i]);
  store.mixed = mixed && !old;
  store.offline = Boolean(old);
  store.behind = behind;
  store.updating = (mixed || behind) && Boolean(old);
  store.offlineSince = old?.generatedAt ?? null;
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
