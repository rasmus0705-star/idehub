import { button, el, notice } from './dom.js';

import { finishPendingEdit } from './lib/pending-edit.js';

const standalone = matchMedia('(display-mode: standalone)');
const appleMobile = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1);
const android = /Android/.test(navigator.userAgent);
let installEvent;
let installedInBrowser = false;
let registration;
let lastCheck = 0;
let version;
let installingUpdate = false;
const installArea = document.getElementById('pwa-install');
const installDialog = document.getElementById('install-dialog');
const installButton = document.getElementById('install-confirm');
const installHelp = document.getElementById('install-help');
const dismissKey = 'idehub-install-offer-dismissed';
let canShowAutomatically = () => false;
let autoPromptReady = false;
let offered = false;

function isInstalled() {
  return standalone.matches || navigator.standalone || installedInBrowser;
}

function rememberDismissal() {
  try { localStorage.setItem(dismissKey, 'true'); } catch {}
}

function wasDismissed() {
  try { return localStorage.getItem(dismissKey) === 'true'; } catch { return false; }
}

function showInstall() {
  if (isInstalled() || installDialog.open || document.getElementById('dialog').open) return false;
  installDialog.showModal();
  return true;
}

export function maybeShowInstall() {
  if ((!installEvent && !autoPromptReady) || offered || wasDismissed() || !navigator.onLine ||
      document.visibilityState !== 'visible' || !canShowAutomatically()) return;
  offered = showInstall();
}

function versionLine() {
  return version == null ? null : el('small', { class: 'muted block' }, 'Version ' + version);
}
function helpText() {
  if (appleMobile) return 'Åbn IdéHub i Safari. Vælg Del og derefter Føj til hjemmeskærm.';
  if (android) return 'Åbn menuen i Chrome, og vælg Installér app eller Føj til startskærm.';
  return 'I Chrome eller Edge kan du installere IdéHub fra adresselinjen eller browserens menu.';
}
function renderInstall() {
  if (isInstalled()) {
    installDialog.close();
    installArea.hidden = !version;
    installArea.replaceChildren(...[versionLine()].filter(Boolean));
    return;
  }
  installButton.hidden = !installEvent;
  installHelp.hidden = Boolean(installEvent);
  if (!installEvent) installHelp.textContent = helpText();
  installArea.hidden = false;
  installArea.replaceChildren(...[button('Installér IdéHub', showInstall), versionLine()].filter(Boolean));
}

async function installFromDialog() {
  const prompt = installEvent;
  if (!prompt) return;
  installEvent = null;
  installDialog.close();
  rememberDismissal();
  try {
    await prompt.prompt();
    const choice = await prompt.userChoice;
    installedInBrowser = choice?.outcome === 'accepted';
  } catch {
    renderInstall();
    showInstall();
  }
  renderInstall();
}

function showUpdate() {
  const update = document.getElementById('update');
  update.hidden = !registration?.waiting || !navigator.serviceWorker.controller;
}
function readVersion() {
  const controller = navigator.serviceWorker.controller || registration?.active;
  if (!controller) return;
  const channel = new MessageChannel();
  const timeout = setTimeout(() => channel.port1.close(), 1500);
  channel.port1.onmessage = event => {
    clearTimeout(timeout);
    channel.port1.close();
    if (Number.isInteger(event.data)) {
      version = event.data;
      renderInstall();
    }
  };
  controller.postMessage('version', [channel.port2]);
}
function checkVersion() {
  if (!registration || !navigator.onLine || Date.now() - lastCheck < 300000) return;
  lastCheck = Date.now();
  void registration.update().catch(() => {});
}

export function startPwa(isSuitablePage) {
  canShowAutomatically = isSuitablePage;
  renderInstall();
  installButton.addEventListener('click', installFromDialog);
  document.getElementById('install-dismiss').addEventListener('click', () => {
    rememberDismissal();
    installDialog.close();
  });
  installDialog.addEventListener('cancel', rememberDismissal);
  setTimeout(() => { autoPromptReady = true; maybeShowInstall(); }, 1800);
  window.addEventListener('online', maybeShowInstall);
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    installEvent = event;
    renderInstall();
    maybeShowInstall();
  });
  window.addEventListener('appinstalled', () => {
    installEvent = null;
    installedInBrowser = true;
    rememberDismissal();
    renderInstall();
  });
  standalone.addEventListener('change', renderInstall);
  if (!('serviceWorker' in navigator)) return;

  const update = document.getElementById('update');
  const updateButton = update.querySelector('button');
  updateButton.addEventListener('click', async () => {
    if (!registration?.waiting) return;
    if (document.getElementById('dialog').open) {
      notice('Gem eller luk formularen, før IdéHub genindlæses.');
      return;
    }
    const focused = document.activeElement;
    if (focused instanceof HTMLElement && focused.matches('input,textarea,select')) focused.blur();
    updateButton.disabled = true;
    if (await finishPendingEdit() === false || !registration.waiting) {
      updateButton.disabled = false;
      return;
    }
    installingUpdate = true;
    registration.waiting.postMessage('skipWaiting');
  });

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    showUpdate();
    if (installingUpdate) location.reload();
    else readVersion();
  });
  window.addEventListener('online', checkVersion);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      checkVersion();
      maybeShowInstall();
    }
  });

  void navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then(async worker => {
    registration = worker;
    const watch = () => registration.installing?.addEventListener('statechange', showUpdate);
    registration.addEventListener('updatefound', watch);
    watch();
    showUpdate();
    await navigator.serviceWorker.ready;
    readVersion();
    checkVersion();
  }).catch(console.error);
}
