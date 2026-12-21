import { supabase } from './supabase.js';
import { el, button } from './dom.js';
import { loginView } from './views/login.js';

import { store } from './store.js';
import { activeProjects, linkForm, projectForm, refreshView, workspace } from './workspace.js';

import { quickNote, dueIdeas } from './ideas.js';

document.documentElement.dataset.theme=localStorage.getItem('idehub-theme')||'system';
const view = document.getElementById('view');
const sidebar = document.getElementById('sidebar');
const pages = { overblik: 'Overblik', projekt: 'Projekt', ideer: 'Idéer', ide: 'Idé', links: 'Links', mere: 'Mere' };
let recovery = false;
let user = null;
let denied = false;
let checking = true;
let loadError = false;
let epoch = 0;
let installPrompt;
let version;
let lastPage;
const shared = new URL(location.href);
let pendingShare = Object.fromEntries(['title','text','url'].map(key=>[key,shared.searchParams.get(key)]));
if(Object.values(pendingShare).some(Boolean)){for(const key of ['title','text','url'])shared.searchParams.delete(key);history.replaceState(null,'',shared);}


const nullNode = () => document.createDocumentFragment();
function route() {
  if (checking) return;
  document.getElementById('quick-actions')?.remove();
  if (recovery || !user || denied || loadError) {
    sidebar.hidden = true;
    navigator.clearAppBadge?.().catch(()=>{});
    if (loadError) view.replaceChildren(el('h1', {}, 'IdéHub'), el('p', {}, 'Forbindelsen til IdéHub kunne ikke oprettes.'), button('Prøv igen', refreshAccess));
    else view.replaceChildren(loginView(recovery, denied, async next => { recovery = next; await refreshAccess(); }));
    return;
  }
  let [page, id] = location.hash.slice(2).split('/');
  if (!Object.hasOwn(pages, page) && page !== 'ny') {
    page = 'overblik';
    history.replaceState(null, '', '#/overblik');
  }
  if (page === 'ny') { history.replaceState(null,'','#/overblik'); if(id==='link') linkForm(); else quickNote(); page='overblik'; }
  if (Object.values(pendingShare).some(Boolean)) { const data=pendingShare; pendingShare={}; const url=data.url||data.text?.match(/https?:\/\/[^\s]+/)?.[0]; if(url)linkForm({url,title:data.title||''});else quickNote({text:data.text||data.title||''}); }
  lastPage = page;
  sidebar.hidden = false;
  document.getElementById('project-nav').replaceChildren(...activeProjects().map(p=>el('a',{href:'#/projekt/'+encodeURIComponent(p.slug)},p.name)));
  sidebar.querySelectorAll('nav a').forEach(link => {
    if (link.hash === '#/' + page) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  const actions = page === 'mere'
    ? [installPrompt ? button('Installér app', () => installPrompt.prompt()) : null,
       /iPhone|iPad/.test(navigator.userAgent)&&!matchMedia('(display-mode: standalone)').matches ? el('p',{class:'muted'},'I Safari: Del → Føj til hjemmeskærm.') : null,
       version ? el('small',{class:'muted block'},'Version '+version) : null,
       button('Log ud', () => supabase.auth.signOut({ scope: 'local' }))]
    : [];
  const menu=el('details',{},el('summary',{'aria-label':'Flere måder at tilføje'},'▾'),el('div',{class:'panel stack'},button('Nyt notat',()=>quickNote()),button('Nyt link',()=>linkForm()),button('Nyt projekt',()=>projectForm())));
  const quick=el('div',{id:'quick-actions',class:'row'},button('+',()=>quickNote(),{'aria-label':'Hurtigt notat',class:'primary'}),menu);
  let hold;quick.firstChild.addEventListener('pointerdown',()=>{hold=setTimeout(()=>{menu.open=true;},550);});
  for(const event of ['pointerup','pointercancel','pointerleave'])quick.firstChild.addEventListener(event,()=>clearTimeout(hold));
  document.body.append(quick);
  const count=dueIdeas().length;
  if(count)navigator.setAppBadge?.(count).catch(()=>{});else navigator.clearAppBadge?.().catch(()=>{});
  const content = workspace(page, id ? decodeURIComponent(id) : '');
  view.replaceChildren(page==='projekt'?nullNode():el('h1',{},pages[page]),...content.filter(Boolean),...actions.filter(Boolean));
}

async function refreshAccess() {
  const current = ++epoch;
  checking = true;
  const { data: { session }, error } = await supabase.auth.getSession();
  let mayEnter = false;
  let accessError = error;
  if (session && !recovery) {
    if(!navigator.onLine) mayEnter=await store.admitted(session.user.id);
    else {
    const { data, error: memberError } = await supabase.from('hub_members').select('user_id').eq('user_id', session.user.id).maybeSingle();
    mayEnter = !!data;
    accessError = memberError;
    if(!data&&!memberError)await store.revoke(session.user.id);
    }
  }
  if (current !== epoch) return;
  try { if (mayEnter) await store.open(session.user.id,navigator.onLine,()=>{ if(store.failed.length) document.getElementById('notifications').textContent='Der er fejlede ændringer under Mere.'; if(lastPage!=='ide' && !document.getElementById('dialog').open && !view.contains(document.activeElement))route(); }); else store.close(); }
  catch (error) { accessError = error; store.close(); }
  if (current !== epoch) return;
  user = session?.user ?? null;
  denied = !!user && !mayEnter;
  loadError = !!accessError;
  checking = false;
  route();
}

refreshView(route);
supabase.auth.onAuthStateChange(event => {
  if (event === 'PASSWORD_RECOVERY') recovery = true;
  if (['INITIAL_SESSION', 'SIGNED_OUT', 'SIGNED_IN', 'PASSWORD_RECOVERY'].includes(event)) setTimeout(refreshAccess, 0);
});
addEventListener('hashchange', route);
addEventListener('online', refreshAccess);
addEventListener('offline',()=>{if(lastPage==='mere')route();});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible' && navigator.onLine)void refreshAccess();});
addEventListener('idehub-refresh', route);
addEventListener('beforeinstallprompt', event => { event.preventDefault(); installPrompt = event; route(); });
addEventListener('appinstalled', () => { installPrompt = null; route(); });

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').then(registration => {
    const channel=new MessageChannel();
    channel.port1.onmessage=event=>{version=event.data;channel.port1.close();if(lastPage==='mere')route();};
    (registration.active||navigator.serviceWorker.controller)?.postMessage('version',[channel.port2]);
    const update = document.getElementById('update');
    const onUpdate = () => { update.hidden = !registration.waiting || !navigator.serviceWorker.controller; };
    onUpdate();
    registration.addEventListener('updatefound', () => registration.installing?.addEventListener('statechange', onUpdate));
    update.querySelector('button').addEventListener('click', () => registration.waiting?.postMessage('skipWaiting'));
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!update.hidden) location.reload(); });
  }).catch(console.error);
}
