import { supabase } from './supabase.js';
import { el, button } from './dom.js';
import { loginView } from './views/login.js';

import { store } from './store.js';
import { activeProjects, linkForm, projectForm, refreshView, workspace } from './workspace.js';

import { quickNote } from './ideas.js';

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

const nullNode = () => document.createDocumentFragment();
function route() {
  if (checking) return;
  document.getElementById('quick-actions')?.remove();
  if (recovery || !user || denied || loadError) {
    sidebar.hidden = true;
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
  sidebar.hidden = false;
  document.getElementById('project-nav').replaceChildren(...activeProjects().map(p=>el('a',{href:'#/projekt/'+encodeURIComponent(p.slug)},p.name)));
  sidebar.querySelectorAll('nav a').forEach(link => {
    if (link.hash === '#/' + page) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  const actions = page === 'mere'
    ? [installPrompt ? button('Installér app', () => installPrompt.prompt()) : null,
       button('Log ud', () => supabase.auth.signOut({ scope: 'local' }))]
    : [];
  const menu=el('details',{},el('summary',{'aria-label':'Flere m?der at tilf?je'},'?'),el('div',{class:'panel stack'},button('Nyt notat',()=>quickNote()),button('Nyt link',()=>linkForm()),button('Nyt projekt',()=>projectForm())));
  const quick=el('div',{id:'quick-actions',class:'row'},button('+',()=>quickNote(),{'aria-label':'Hurtigt notat',class:'primary'}),menu);
  let hold;quick.firstChild.addEventListener('pointerdown',()=>{hold=setTimeout(()=>{menu.open=true;},550);});
  for(const event of ['pointerup','pointercancel','pointerleave'])quick.firstChild.addEventListener(event,()=>clearTimeout(hold));
  document.body.append(quick);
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
    const { data, error: memberError } = await supabase.from('hub_members').select('user_id').eq('user_id', session.user.id).maybeSingle();
    mayEnter = !!data;
    accessError = memberError;
  }
  if (current !== epoch) return;
  try { if (mayEnter) await store.open(session.user.id); else store.close(); }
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
addEventListener('idehub-refresh', route);
addEventListener('beforeinstallprompt', event => { event.preventDefault(); installPrompt = event; route(); });
addEventListener('appinstalled', () => { installPrompt = null; route(); });

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').then(registration => {
    const update = document.getElementById('update');
    const onUpdate = () => { update.hidden = !registration.waiting || !navigator.serviceWorker.controller; };
    onUpdate();
    registration.addEventListener('updatefound', () => registration.installing?.addEventListener('statechange', onUpdate));
    update.querySelector('button').addEventListener('click', () => registration.waiting?.postMessage('skipWaiting'));
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!update.hidden) location.reload(); });
  }).catch(console.error);
}
