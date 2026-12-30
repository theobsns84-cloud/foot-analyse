// Service worker: keeps a copy of the SHELL of the site (page, style, scripts, manifest, icons) so that the installed
// application opens without network. The data are none of its business: the page stores them itself, as one dated set
// (js/data.js), and says when it shows them.
// Network first, decided once for each opening of the page and never file by file, because an old script beside a new one
// may leave the page blank: the whole shell is asked again; received in time, it replaces the copy and the page opens on
// it; otherwise the page opens on the copy, whole.

const CACHE = 'foot-analyse-shell-v1';
/** Where a shell is written first: a copy cut half-way never replaces the good one. One received too late for the opening under
    way, whose scripts may still be loading, waits here for the next opening. */
const NEXT = 'foot-analyse-shell-next';
const FAMILY = 'foot-analyse-shell-';
/** Every file the page needs, `sw.js` aside. test/pwa.test.js fails when a file of web/ is missing here. */
const SHELL = [
  './',
  'index.html',
  'styles.css',
  'manifest.webmanifest',
  'icons/apple-touch-icon.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'js/app.js',
  'js/books.js',
  'js/data.js',
  'js/home.js',
  'js/lists.js',
  'js/match.js',
  'js/matchfolds.js',
  'js/pages.js',
  'js/parameters.js',
  'js/players.js',
  'js/pwa.js',
  'js/reliability.js',
  'js/util.js',
];
/** After this long, the stored copy (when there is one) is better than waiting. */
const PATIENCE_MS = 4000;
/** A shell that has not arrived whole after this long is dropped: the worker is not held by a text that never ends. */
const LIMIT_MS = 30_000;

const scope = () => self.registration.scope;
const absolute = (file) => new URL(file, scope()).href;

/** The address a file is stored under: without its query nor its #name. */
function keyOf(address) {
  const url = new URL(address);
  url.search = '';
  url.hash = '';
  return url.href;
}

/** The whole shell from the network, every text read to its end: what is done with it afterwards never waits for the network.
    Fails when a single file does, or after LIMIT_MS: nothing has been written then. */
async function receive(cache) {
  const giveUp = typeof AbortController === 'function' ? new AbortController() : null;
  const one = async (file) => {
    const res = await fetch(absolute(file), { cache, ...(giveUp ? { signal: giveUp.signal } : {}) });
    // A redirect that the browser followed holds another file: stored under this name, the page would stay blank.
    if (res.status !== 200 || res.redirected) throw new Error(`${file}: ${res.redirected ? 'redirected' : res.status}`);
    const type = res.headers.get('content-type');
    return [absolute(file), new Response(await res.arrayBuffer(), { status: 200, headers: type ? { 'content-type': type } : {} })];
  };
  let timer;
  const tooLong = new Promise((_, fail) => (timer = setTimeout(() => fail(new Error('the shell never ended')), LIMIT_MS)));
  try {
    return await Promise.race([Promise.all(SHELL.map(one)), tooLong]);
  } catch (error) {
    giveUp?.abort(); // the other files are of no use without this one
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

let last = Promise.resolve();
/** What writes in the storage goes one at a time. Nothing here may wait for the network: every opening passes by it. */
const inTurn = (job) => (last = last.then(job, job));

/** No room for all of it: no copy is better than half of one. */
async function write(name, files) {
  try {
    const cache = await caches.open(name);
    await Promise.all(files.map(([key, res]) => cache.put(key, res)));
  } catch (error) {
    await caches.delete(name);
    throw error;
  }
}

/** Openings (and the installation) are numbered as they start: a shell asked for earlier may arrive after a newer one. */
let openings = 0;
let newest = 0; // the number of the latest one whose shell was stored

/** The shell of an opening waits to become the copy, unless a later opening has already stored its own. */
async function keep(files, opening) {
  if (opening < newest) return;
  await caches.delete(NEXT);
  await write(NEXT, files);
  newest = opening;
}

/** The shell that waits becomes the copy, if it was written to the end. Cut half-way, this starts again at the next opening. */
async function promote() {
  if (!(await caches.keys()).includes(NEXT)) return;
  const next = await caches.open(NEXT);
  const files = await Promise.all(SHELL.map(async (file) => [absolute(file), await next.match(absolute(file))]));
  if (files.every(([, res]) => res)) await write(CACHE, files);
  await caches.delete(NEXT);
}

async function install() {
  const opening = ++openings;
  const files = await receive('reload');
  await inTurn(async () => {
    await keep(files, opening);
    if (!(await storedCopy(absolute('./')))) await promote(); // else a page may be opening on the former copy
  });
  await self.skipWaiting();
}

async function activate() {
  for (const name of await caches.keys()) if (name.startsWith(FAMILY) && name !== CACHE && name !== NEXT) await caches.delete(name);
  await self.clients.claim();
}

/** Only the shell: a GET of this site, inside its folder, and neither the data nor the local engine. */
function isShell(request) {
  if (request.method !== 'GET') return false;
  const url = new URL(request.url);
  const base = new URL(scope());
  if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) return false;
  return !/^(data|api)(\/|$)/.test(url.pathname.slice(base.pathname.length));
}

async function storedCopy(address) {
  try {
    return await (await caches.open(CACHE)).match(keyOf(address), { ignoreSearch: true, ignoreVary: true });
  } catch {
    return undefined;
  }
}

/** The page opens: which shell, for it and for everything it will ask. An address that is not stored opens the site. */
async function openPage(request, received, opening) {
  await inTurn(promote).catch(() => {});
  if (!(await storedCopy(absolute('./')))) return { inTime: false, answer: await fetch(request) }; // nothing to fall back on: the network, whatever it says
  let timer;
  const late = new Promise((done) => (timer = setTimeout(done, PATIENCE_MS, null)));
  const files = await Promise.race([received, late]);
  clearTimeout(timer);
  if (files) await inTurn(() => keep(files, opening).then(promote)).catch(() => {});
  const page = (await storedCopy(request.url)) ?? (await storedCopy(absolute('./')));
  return { inTime: Boolean(files), answer: page ?? (await fetch(request)) }; // no page left: no room was found for the copy
}

self.addEventListener('install', (event) => event.waitUntil(install()));
self.addEventListener('activate', (event) => event.waitUntil(activate()));
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (!isShell(request)) return;
  if (request.mode !== 'navigate') {
    // A part of a page already opened: from the copy it was opened on. Without a copy, the network or its error.
    event.respondWith(storedCopy(request.url).then((copy) => copy ?? fetch(request)));
    return;
  }
  const opening = ++openings;
  const received = receive('no-cache').catch(() => null);
  const opened = openPage(request, received, opening);
  event.respondWith(opened.then(({ answer }) => answer));
  const kept = opened.then(async ({ inTime }) => {
    const files = inTime ? null : await received;
    if (files) await inTurn(() => keep(files, opening));
  });
  event.waitUntil(kept.catch(() => {})); // no network, or no room left: nothing is stored
});
