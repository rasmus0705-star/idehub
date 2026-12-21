import { supabase } from './supabase.js';
import { el, button } from './dom.js';
import { loginView } from './views/login.js';

import { store } from './store.js';
import { activeProjects, linkForm, projectForm, refreshView, workspace } from './workspace.js';

import { quickNote, dueIdeas } from './ideas.js';
import { sharedDraft } from './lib/share.js';
import { maybeShowInstall, startPwa } from './pwa.js';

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
let lastPage;
const shareKey = 'idehub-pending-share';
const sharedUrl = new URL(location.href);
let pendingShare = sharedDraft(sharedUrl.searchParams);
if (pendingShare) {
  for (const key of ['title','text','url']) sharedUrl.searchParams.delete(key);
  history.replaceState(null, '', sharedUrl);
  try { sessionStorage.setItem(shareKey, JSON.stringify(pendingShare)); } catch {}
} else {
  try { pendingShare = JSON.parse(sessionStorage.getItem(shareKey)); } catch {}
}


const directLaunch = !!pendingShare || sharedUrl.searchParams.has('code') ||
  !['', '#/overblik', '#/login'].includes(sharedUrl.hash);

const nullNode = () => document.createDocumentFragment();
function route() {
  if (checking) return;
  document.getElementById('quick-actions')?.remove();
  if (recovery || !user || denied || loadError) {
    sidebar.hidden = true;
    document.getElementById('dialog').close();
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
  if (pendingShare) {
    const draft = pendingShare;
    pendingShare = null;
    try { sessionStorage.removeItem(shareKey); } catch {}
    if (draft.kind === 'link') linkForm(draft);
    else quickNote({ text: draft.text });
  }
  document.getElementById('pwa-install').dataset.section = page;
  lastPage = page;
  sidebar.hidden = false;
  document.getElementById('project-nav').replaceChildren(...activeProjects().map(p=>el('a',{href:'#/projekt/'+encodeURIComponent(p.slug)},p.name)));
  sidebar.querySelectorAll('nav a').forEach(link => {
    if (link.hash === '#/' + page) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  const actions = page === 'mere' ? [button('Log ud', () => supabase.auth.signOut({ scope: 'local' }))] : [];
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

function refreshViewAfterSync() {
  if (store.failed.length) document.getElementById('notifications').textContent = 'Der er fejlede ændringer under Mere.';
  if (lastPage!=='ide' && !document.getElementById('dialog').open && !view.contains(document.activeElement)) route();
}

async function refreshAccess({ background = false } = {}) {
  const current = ++epoch;
  checking = true;
  let session, accessError;
  let mayEnter = false;
  let online = navigator.onLine;
  try {
    const result = await supabase.auth.getSession();
    session = result.data.session;
    accessError = result.error;
    if (session && !recovery && !accessError) {
      if (online) {
        const response = await supabase.from('hub_members').select('user_id').eq('user_id', session.user.id).maybeSingle();
        if (response.error && (response.status === 0 || !navigator.onLine)) {
          online = false;
        } else {
          mayEnter = Boolean(response.data);
          accessError = response.error;
          if (!mayEnter && !accessError && current===epoch) await store.revoke(session.user.id);
        }
      }
      if (!online) mayEnter = await store.admitted(session.user.id);
    }
    if (current !== epoch) return;
    if (mayEnter) await store.open(session.user.id, online, refreshViewAfterSync);
    else store.close();
  } catch (error) {
    if (current !== epoch) return;
    mayEnter = false;
    accessError = error;
    store.close();
  }
  if (current !== epoch) return;
  const sameMember = !!user && user.id === session?.user?.id && mayEnter && !accessError;
  user = session?.user ?? null;
  denied = !!user && !mayEnter;
  loadError = !!accessError;
  checking = false;
  if (background && sameMember && (lastPage==='ide' || view.contains(document.activeElement) || document.getElementById('dialog').open)) return;
  route();
  maybeShowInstall();
}

refreshView(route);
supabase.auth.onAuthStateChange(event => {
  if (event === 'PASSWORD_RECOVERY') recovery = true;
  if (['INITIAL_SESSION', 'SIGNED_OUT', 'SIGNED_IN', 'PASSWORD_RECOVERY'].includes(event)) setTimeout(() => refreshAccess({ background:event==='SIGNED_IN' && Boolean(user) }), 0);
});
addEventListener('hashchange', route);
addEventListener('online', () => refreshAccess({ background: true }));
addEventListener('offline',()=>{if(lastPage==='mere')route();});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible' && navigator.onLine)void refreshAccess({ background: true });});
addEventListener('idehub-refresh', route);
startPwa(() => !directLaunch && !checking && !recovery && !denied && !loadError &&
  (!user || lastPage === 'overblik'));
