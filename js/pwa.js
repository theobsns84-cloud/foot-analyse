// The site as an application on the phone: registers the service worker and shows how to install.
// Nothing here is needed to read the site: on the local engine, inside a frame (claude.ai) or in a browser that lacks
// these features, both functions do nothing. No import: data.js, which every module uses, depends on this file.

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

/** May this page keep files for later? Only the real site: top window, https, not the local engine, storage available. */
export function canStore() {
  try {
    // In a sandboxed frame, reading `caches` or the top window may throw.
    return window.top === window.self && location.protocol === 'https:' && !LOCAL_HOSTS.includes(location.hostname) && Boolean(globalThis.caches);
  } catch {
    return false;
  }
}

let invitation = null; // the event by which the browser says that it can install the site itself
let onInvitation = () => {};

// Listened to from the start: the browser may fire it before the analysis is loaded, and does so once.
if (typeof window !== 'undefined') {
  window.addEventListener?.('beforeinstallprompt', (event) => {
    if (!canStore()) return;
    event.preventDefault(); // our button replaces the banner of the browser
    invitation = event;
    onInvitation();
  });
}

function element(tag, text, cls) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text) node.append(text);
  return node;
}

function runsAsApplication() {
  return Boolean(globalThis.navigator?.standalone || (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches));
}

function isApple() {
  const nav = globalThis.navigator;
  // An iPad introduces itself as a Mac; a real Mac has no touch screen.
  return /iPhone|iPad|iPod/.test(nav?.userAgent ?? '') || (/Mac/.test(nav?.platform ?? '') && nav?.maxTouchPoints > 1);
}

function showInstallHelp() {
  const box = document.getElementById('install');
  if (!box || !canStore() || runsAsApplication()) return;
  const how = isApple()
    ? 'Sur iPhone : ouvrez cette page dans Safari, touchez le bouton Partager, puis « Sur l’écran d’accueil ».'
    : 'Sur Android : ouvrez le menu du navigateur (les trois points), puis « Installer l’application » ou « Ajouter à l’écran d’accueil ».';
  const button = element('button', 'Installer', 'btn');
  button.setAttribute('type', 'button');
  button.addEventListener('click', async () => {
    const event = invitation;
    invitation = null; // the browser accepts one use of each invitation
    button.hidden = true;
    try {
      await event?.prompt();
    } catch {
      // refused by the browser: the sentence above still tells how to do it
    }
  });
  onInvitation = () => (button.hidden = !invitation);
  onInvitation();
  const help = element('details');
  help.append(element('summary', 'Installer l’application sur le téléphone'), element('p', how), button, element('p', 'L’application affiche la dernière analyse reçue. Sans réseau, elle le dit en haut de la page.'));
  box.replaceChildren(help);
  box.hidden = false;
  window.addEventListener?.('appinstalled', () => (box.hidden = true));
}

/** Called once, after the first render. Whatever fails here, the page is already there. */
export function startApp() {
  try {
    if (canStore() && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  } catch {
    // refused by the browser: the site works without it
  }
  try {
    showInstallHelp();
  } catch {
    // no install help
  }
}
