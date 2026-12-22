const VERSION = 17;
const CACHE = 'idehub-v' + VERSION;
const files = ['./','./index.html','./manifest.webmanifest','./config.js','./css/app.css',
  './js/store.js','./js/workspace.js','./js/lib/labels.js','./js/ideas.js','./js/lib/suggest.js','./js/imports.js','./js/lib/bookmarks.js','./vendor/supabase-2.90.1.js','./js/lib/idb.js','./js/lib/date-da.js','./js/lib/ics.js','./js/components/date-chip.js','./js/components/attachments.js','./js/lib/site-state.js','./js/site-status.js','./js/components/tag-field.js','./js/lib/pending-edit.js','./js/pwa.js','./js/lib/share.js','./js/app.js','./js/dom.js','./js/supabase.js','./js/views/login.js',
  './icons/icon-192.png','./icons/icon-512.png','./icons/icon-maskable-512.png','./icons/apple-touch-icon.png'];
self.addEventListener('install', event => event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(files.map(file => new Request(file, { cache: 'reload' }))))));
self.addEventListener('activate', event => event.waitUntil(Promise.all([
  caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('idehub-v') && key !== CACHE).map(key => caches.delete(key)))),
  self.clients.claim(),
])));
self.addEventListener('message', event => { if (event.data === 'skipWaiting') self.skipWaiting(); if(event.data==='version')event.ports[0]?.postMessage(VERSION); });
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || !url.href.startsWith(self.registration.scope)) return;
  const cachedRequest = event.request.mode === 'navigate' ? self.registration.scope : url.href;
  event.respondWith(caches.open(CACHE).then(async cache => (await cache.match(cachedRequest)) || fetch(event.request)));
});
