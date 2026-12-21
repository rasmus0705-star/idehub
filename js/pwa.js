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

function versionLine() {
  return version == null ? null : el('small', { class: 'muted block' }, 'Version ' + version);
}
function helpText() {
  if (appleMobile) return 'Åbn IdéHub i Safari. Vælg Del og derefter Føj til hjemmeskærm.';
  if (android) return 'Åbn menuen i Chrome, og vælg Installér app eller Føj til startskærm.';
  return 'I Chrome eller Edge kan du installere IdéHub fra adresselinjen eller browserens menu.';
}
function renderInstall() {
  if (standalone.matches || navigator.standalone || installedInBrowser) {
    installArea.hidden = !version;
    installArea.replaceChildren(...[versionLine()].filter(Boolean));
    return;
  }
  installArea.hidden = false;
  const content = installEvent
    ? button('Installér IdéHub', async () => {
        const prompt = installEvent;
        if (!prompt) return;
        installEvent = null;
        try {
          await prompt.prompt();
          const choice = await prompt.userChoice;
          installedInBrowser = choice?.outcome === 'accepted';
        } catch {
          notice(helpText());
        }
        renderInstall();
      })
    : el('details', {}, el('summary', {}, 'Installér IdéHub'), el('p', {}, helpText()));
  installArea.replaceChildren(...[content, versionLine()].filter(Boolean));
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

export function startPwa() {
  renderInstall();
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    installEvent = event;
    renderInstall();
  });
  window.addEventListener('appinstalled', () => {
    installEvent = null;
    installedInBrowser = true;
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
    if (document.visibilityState === 'visible') checkVersion();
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
