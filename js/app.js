// Site shell: routing on plain #names, data loading, and the link with the local engine
// when the site is opened from the user's own computer.

import { store, ui, onRerender, loadData, getStatus } from './data.js';
import { $, h, fmt, hideTip } from './util.js';
import { renderHome, renderMatches } from './home.js';
import { renderMatch } from './match.js';
import { renderReliability } from './reliability.js';
import { renderLedger, renderMethod } from './pages.js';
import { renderBooks } from './books.js';
import { renderPlayers } from './players.js';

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

function render({ keepScroll = false } = {}) {
  hideTip();
  const r = route();
  const focusId = keepScroll ? document.activeElement?.id : null;
  if (!keepScroll && r.fold) ui.open[r.fold] = true;
  app.replaceChildren(!store.site ? emptyState() : r.page === 'match' ? renderMatch(r.id) : PAGES[r.page]());
  for (const a of document.querySelectorAll('.nav a, .tabbar a')) {
    if (a.getAttribute('href') === `#${r.nav}`) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  if (!keepScroll) land(r.fold) || window.scrollTo(0, 0);
  else if (focusId) document.getElementById(focusId)?.focus({ preventScroll: true });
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
  else if (engine?.busy) statusText.textContent = 'Une analyse est en cours, lancée hors de cette page. Le site se mettra à jour quand elle sera terminée.';
  else if (at) statusText.textContent = `Analyse du ${fmt.stamp(at)}${Date.now() - Date.parse(at) > 6 * 3_600_000 ? ' · cotes à revérifier' : ''}`;
  else statusText.textContent = '';
}

const content = () => JSON.stringify([store.site, store.matches, store.backtest, store.ledger, store.alerts, store.players]);

/** Reads the data again. Same data: the page is left alone, a redraw would close what the visitor has unfolded. */
async function reload() {
  const before = content();
  await loadData();
  if (!store.site || content() !== before) render({ keepScroll: true });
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
    if (finished || finishedElsewhere || changed) await reload();
    else if (!store.site) render({ keepScroll: true });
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

onRerender(() => render({ keepScroll: true }));
window.addEventListener('hashchange', () => render());

statusText.textContent = 'Chargement…';
await loadData();
render({ keepScroll: !route().fold });
renderStatus();
if (LOCAL) tick();
