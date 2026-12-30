// Site shell: routing on plain #names, data loading, and the link with the local engine
// when the site is opened from the user's own computer.

import { store, ui, onRerender, loadData, getStatus, clock, versionOf } from './data.js';
import { $, h, fmt, hideTip, parisDay } from './util.js';
import { renderHome, renderMatches } from './home.js';
import { renderMatch } from './match.js';
import { renderReliability } from './reliability.js';
import { renderLedger, renderMethod } from './pages.js';
import { renderBooks } from './books.js';
import { renderPlayers } from './players.js';
import { canStore, startApp } from './pwa.js';

const PAGES = { accueil: renderHome, matchs: renderMatches, joueurs: renderPlayers, bilan: renderLedger, fiabilite: renderReliability, cotes: renderBooks, methode: renderMethod };
/** Pages reached by links only: the entry of the bars they belong to. */
const PARENT = { cotes: 'matchs', methode: 'fiabilite' };
const app = $('#app');
const statusText = $('#status-text');
const refreshBtn = $('#refresh');

/** The engine only exists when the site is served by the local server. */
const LOCAL = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
let engine = null; // last status of the local engine
let timer = null;
let lastDailyAt = null;
let notice = null; // the notice above the page (no network, or an incomplete analysis), null when there is none
let drawnOn = null; // the day in Paris when the page was last drawn: « Aujourd’hui » depends on it
/** Back on the page after this long, the visitor gets the latest analysis. */
const AWAY_MS = 5 * 60_000;
/** The site was between two analyses: the page reads again by itself after this long, so many times in a row. */
const MIXED_MS = 10_000;
const MIXED_TRIES = 3;

function route() {
  let name = '';
  try {
    name = decodeURIComponent(location.hash.slice(1));
  } catch {
    // malformed address: fall back to the home page
  }
  const [, id, scorers] = /^match-(\d+)(-buteurs)?$/.exec(name) ?? [];
  if (id) return { page: 'match', id, nav: 'matchs', fold: scorers ? 'm-players' : null };
  const page = Object.hasOwn(PAGES, name) ? name : 'accueil';
  return { page, nav: PARENT[page] ?? page };
}

function emptyState() {
  const running = engine?.running;
  return h(
    'section',
    { class: 'page-head' },
    h('h1', null, running ? 'Analyse en cours' : 'Aucune analyse disponible'),
    h('p', { class: 'lede' }, running ? engine.message ?? 'Démarrage…' : LOCAL ? 'Cliquez sur « Actualiser » pour lancer la première analyse.' : 'Le site n’a pas encore reçu de données.'),
    running ? h('p', { class: 'note' }, 'La toute première analyse télécharge l’historique et rejoue cinq saisons : comptez quelques minutes.') : null,
    engine?.lastError ? h('p', { class: 'notice' }, engine.busy ? engine.lastError : `Dernière erreur : ${engine.lastError}`) : null,
  );
}

/** Brings an unfolded section of the page under the band, its heading focused for the keyboard and the screen readers. */
function land(id) {
  const section = id && document.getElementById(id);
  if (!section) return false;
  section.scrollIntoView();
  section.querySelector('summary').focus({ preventScroll: true });
  return true;
}

const RELOAD = 'Rechargez la page dans quelques minutes.';

/** Without network, or with files of two analyses: said first, on every page. Null when the analysis has just been received. */
function dataNotice() {
  if (store.mixed) return h('p', { class: 'notice' }, `Mise à jour en cours : l’analyse affichée est incomplète pour l’instant. ${tries < MIXED_TRIES ? 'La page réessaie toute seule.' : RELOAD}`);
  if (!store.offline) return null;
  const shown = `Vous voyez l’analyse du ${fmt.stamp(store.offlineSince)} : les cotes ont pu changer, vérifiez-les sur Winamax avant de valider quoi que ce soit.`;
  return store.updating ? h('p', { class: 'notice' }, `Mise à jour en cours. ${shown} ${RELOAD}`) : h('p', { class: 'notice offline' }, `Hors connexion. ${shown}`);
}

/** Puts or removes the notice alone: what the visitor has unfolded in the page stays open. */
function refreshNotice() {
  const next = dataNotice();
  if (next?.textContent === notice?.textContent) return;
  notice?.remove();
  if (next) app.prepend(next);
  notice = next;
}

function render({ keepScroll = false } = {}) {
  hideTip();
  const r = route();
  const focusId = keepScroll ? document.activeElement?.id : null;
  if (!keepScroll && r.fold) ui.open[r.fold] = true;
  drawnOn = parisDay();
  // Between two analyses, the site is not without data: the notice alone says what happens.
  const page = !store.site ? (store.mixed && !engine?.running ? null : emptyState()) : r.page === 'match' ? renderMatch(r.id) : PAGES[r.page]();
  notice = dataNotice();
  app.replaceChildren(...[notice, page].filter(Boolean));
  for (const a of document.querySelectorAll('.nav a, .tabbar a')) {
    if (a.getAttribute('href') === `#${r.nav}`) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  if (!keepScroll) land(r.fold) || window.scrollTo(0, 0);
  else if (focusId) document.getElementById(focusId)?.focus({ preventScroll: true });
}

/** « · compositions relues à 19:42 », when the line-ups were read again after the analysis; the day too when it is another one. */
function reread({ generatedAt, updatedAt }) {
  if (!(Date.parse(updatedAt) - Date.parse(generatedAt) > 60_000)) return '';
  const dayOf = (iso) => fmt.stamp(iso).slice(0, -fmt.time(iso).length);
  return ` · compositions relues ${dayOf(updatedAt) === dayOf(generatedAt) ? `à ${fmt.time(updatedAt)}` : `le ${fmt.stamp(updatedAt)}`}`;
}

function renderStatus() {
  const at = store.site?.generatedAt;
  if (engine?.running) {
    statusText.textContent = engine.message ?? 'Analyse en cours…';
    refreshBtn.disabled = true;
    refreshBtn.textContent = 'Analyse en cours…';
    return;
  }
  refreshBtn.disabled = false;
  refreshBtn.textContent = 'Actualiser';
  if (engine?.lastError) statusText.textContent = engine.busy ? engine.lastError : `Échec de la dernière analyse : ${engine.lastError}`;
  else if (store.mixed) statusText.textContent = 'Mise à jour en cours…';
  else if (engine?.busy) statusText.textContent = 'Une analyse est en cours, lancée hors de cette page. Le site se mettra à jour quand elle sera terminée.';
  else if (store.offline) statusText.textContent = `${store.updating ? 'Mise à jour en cours' : 'Hors connexion'} · analyse du ${fmt.stamp(store.offlineSince)}`;
  else if (at) statusText.textContent = `Analyse du ${fmt.stamp(at)}${reread(store.site)}${Date.now() - Date.parse(at) > 6 * 3_600_000 ? ' · cotes à revérifier' : ''}`;
  else statusText.textContent = '';
}

const content = () => JSON.stringify([store.site, store.matches, store.backtest, store.ledger, store.alerts, store.players]);

/** Did the last reading leave less than what was on the screen: a file that was there is missing, or an older analysis? */
function lostGround(shown) {
  if (!shown.site) return shown.mixed && !store.mixed && !store.site; // nothing to lose, except the reason why there is nothing
  const older = Date.parse(versionOf(store.site)) < Date.parse(versionOf(shown.site));
  if (!store.complete) return older || store.missing.some((name) => !shown.missing.includes(name));
  // Without network, a complete stored analysis is worth more than a newer one with holes; a whole one, more than a mixed one.
  return older && (shown.complete || !(store.offline || shown.mixed));
}

/** Reads the data again. Same data: the page is left alone, a redraw would close what the visitor has unfolded. */
async function reload({ keepShown = false } = {}) {
  const before = content();
  const shown = { ...store };
  await loadData();
  const { mixed, updating } = store;
  // The host serves an older analysis than the one already on the screen: nothing to say of it, unless the page opened on that very notice.
  if (store.behind && shown.site && !shown.updating && versionOf(shown.site) === versionOf(store.site)) Object.assign(store, { offline: false, offlineSince: null, updating: false });
  if ((keepShown || mixed) && lostGround(shown)) {
    // Six good files of an older analysis, or files of two analyses: the network is there, only the host is late.
    const received = mixed || (store.complete && !store.offline);
    Object.assign(store, shown);
    if (received) Object.assign(store, { offline: false, offlineSince: null, updating: false });
    else if (canStore() && !store.mixed) Object.assign(store, { offline: true, offlineSince: shown.site.generatedAt, updating });
  }
  if (!store.site || content() !== before || parisDay() !== drawnOn) render({ keepScroll: true });
  else refreshNotice();
  followUp(mixed || store.mixed);
}

let tries = 0; // readings made by the page itself, in a row, because the last one was mixed
let next = null;

/** After a reading: files of two analyses are read again a little later, a few times; a whole reading ends it. */
function followUp(mixed) {
  clock.stop(next);
  if (!mixed) {
    tries = 0;
    return;
  }
  watchReturn(); // also on the local engine, which does not need it otherwise
  if (tries >= MIXED_TRIES) return;
  next = clock.start(() => {
    tries++;
    readAgain();
  }, MIXED_MS);
}

async function tick() {
  clearTimeout(timer);
  const wasRunning = Boolean(engine?.running);
  const wasBusy = Boolean(engine?.busy);
  engine = await getStatus();
  if (engine) {
    refreshBtn.hidden = false;
    const finished = wasRunning && !engine.running;
    const changed = engine.dailyAt && lastDailyAt && engine.dailyAt !== lastDailyAt;
    // An analysis started elsewhere writes its date first, then the site and the players: only its end is sure to have them.
    const finishedElsewhere = wasBusy && !engine.busy && !engine.running;
    if (finished || finishedElsewhere || changed) {
      tries = 0;
      await inTurn(() => reload());
    }
    else if (!store.site || parisDay() !== drawnOn) render({ keepScroll: true });
    lastDailyAt = engine.dailyAt ?? lastDailyAt;
  }
  renderStatus();
  if (engine) timer = setTimeout(tick, engine.running ? 1500 : 20000);
}

refreshBtn.addEventListener('click', async () => {
  refreshBtn.disabled = true;
  statusText.textContent = 'Démarrage…';
  try {
    await fetch('api/refresh', { method: 'POST' });
  } catch {
    statusText.textContent = 'Le moteur local ne répond pas.';
  }
  tick();
});

// ---------- a new reading when the network or the visitor comes back, or after a mixed one ----------
let reading = null; // the reading under way; the next one waits for it
let asked = false;
let watching = false;

function inTurn(job) {
  const done = reading.then(job);
  reading = done.catch(() => {});
  return done;
}

function readAgain() {
  if (asked) return;
  asked = true;
  inTurn(() => {
    asked = false;
    return reload({ keepShown: true });
  })
    .then(renderStatus)
    .catch(() => {});
}

/** The network or the visitor is back: the page may again try by itself. */
function comeBack() {
  tries = 0;
  readAgain();
}

function watchReturn() {
  if (watching) return;
  watching = true;
  window.addEventListener('online', comeBack);
  let hiddenAt = document.visibilityState === 'hidden' ? Date.now() : null; // a link opened in a background tab
  document.addEventListener?.('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      hiddenAt = Date.now();
      return;
    }
    // Without network, every return is a chance to get out of the old analysis. After midnight, « Aujourd’hui » is another day.
    // The same for an incomplete one. The local engine tells the rest itself (see tick).
    const due = store.mixed || (!LOCAL && (store.offline || parisDay() !== drawnOn || Date.now() - hiddenAt > AWAY_MS));
    if (hiddenAt !== null && due) comeBack();
    hiddenAt = null;
  });
}

onRerender(() => render({ keepScroll: true }));
window.addEventListener('hashchange', () => render());

statusText.textContent = 'Chargement…';
reading = loadData();
if (!LOCAL) watchReturn();
await reading;
render({ keepScroll: !route().fold });
renderStatus();
startApp();
followUp(store.mixed);
if (LOCAL) tick();
