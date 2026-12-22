import { el, field, button, notice } from './dom.js';
import { store } from './store.js';
import { kinds, projectStatuses, linkTypes, openIdea, bySort, allowedUrl, slugify } from './lib/labels.js';
import { overviewIdeas, reminders, projectIdeas, ideasView, ideaView, resetIdeaVisit, quickNote } from './ideas.js';
import { suggestProject } from './lib/suggest.js';
import { importLinks, exportBackup, backupDialog } from './imports.js';
import { loadSiteChecks, siteOverview, siteStatus } from './site-status.js';
const filters = { kind:'', linkType:'', linkSort:'group', favorite:false, archived:false, search:'' };
let redraw = () => {};
export const refreshView = render => { redraw = render; };
export const activeProjects = () => store.projects.filter(p => p.status !== 'archived').sort(bySort);
export const select = (options, value = '', onchange) => {
  const input = el('select', onchange ? { onchange } : {}, Object.entries(options).map(([v,label]) => el('option',{ value:v },label)));
  input.value = value;
  return input;
};
export const input = (value='', props={}) => el('input',{ value,...props });
export const area = (value='') => el('textarea',{ value });
const heading = (level, text) => el('h'+level,{},text);
const projectHref = project => '#/projekt/' + encodeURIComponent(project.slug);
export const projectNames = () => Object.fromEntries([['','Uden projekt'],...store.projects.sort(bySort).map(p=>[p.id,p.name])]);
const dialog = () => document.getElementById('dialog');

export async function change(table, op, data, { render = true } = {}) {
  try {
    await store.mutate(table,op,data);
    if (render) redraw();
    return true;
  } catch (error) {
    notice(error.message || 'Ændringen kunne ikke gemmes.');
    return false;
  }
}
export function formDialog(title, fields, submit, extras=[]) {
  const box=dialog();
  const status=el('small',{ role:'status' });
  const save=el('button',{ type:'submit', class:'primary' },'Gem');
  const form=el('form',{ class:'stack', onsubmit:async event => {
    event.preventDefault();
    save.disabled=true;
    try {
      if (await submit()) box.close();
      else status.textContent='Ændringen kunne ikke gemmes.';
    } finally { save.disabled=false; }
  } }, heading(2,title),fields,status,el('div',{ class:'row' },save,button('Annullér',()=>box.close()),extras));
  box.replaceChildren(form);
  if (!box.open) box.showModal();
  form.querySelector('input,textarea')?.focus();
  return form;
}

export function projectForm(project={}) {
  const name=input(project.name,{ required:true,maxLength:80 });
  const slug=input(project.slug,{ required:true,pattern:'[a-z0-9-]+' });
  if (!project.id) name.addEventListener('input',()=>{ slug.value=slugify(name.value); });
  const kind=select(kinds,project.kind||'website');
  const status=select(projectStatuses,project.status||'idea');
  const emoji=input(project.emoji,{ maxLength:12 });
  const colors={'':'Standard','#315dc2':'Blå','#138575':'Turkis','#5b8121':'Grøn','#905cb8':'Lilla','#be426e':'Pink','#ab463d':'Rød','#a9611a':'Orange','#756415':'Gul'};
  const color=select(colors,project.color||'');
  const description=area(project.description);
  const keywords=input(project.keywords?.join(', '));
  const order=input(project.sort_order??0,{ type:'number',step:1, required:true });
  const statusUrl=input(project.status_url,{ type:'url',pattern:'https://.+' });
  const freshnessUrl=input(project.freshness_url,{ type:'url',pattern:'https://.+' });
  const path=input(project.freshness_json_path);
  const maxHours=input(project.freshness_max_hours??48,{ type:'number',min:1,required:true });
  const fields=[field('Navn',name),field('Adresse i IdéHub',slug),el('div',{class:'row'},field('Type',kind),field('Status',status),field('Ikon',emoji),field('Farve',color)),
    field('Beskrivelse',description),field('Nøgleord (adskilt med komma)',keywords),field('Sortering',order),el('details',{},el('summary',{},'Site-status'),field('Status-URL',statusUrl),field('URL til friske data',freshnessUrl),field('JSON-sti til dato',path),field('Maks. alder i timer',maxHours))];
  formDialog(project.id?'Rediger projekt':'Nyt projekt',fields,async()=>{
    const row={ name:name.value.trim(),slug:slug.value,kind:kind.value,status:status.value,emoji:emoji.value||null,color:color.value||null,
      description:description.value,keywords:keywords.value.split(',').map(s=>s.trim()).filter(Boolean),sort_order:Number(order.value),
      status_url:statusUrl.value||null,freshness_url:freshnessUrl.value||null,freshness_json_path:path.value||null,freshness_max_hours:Number(maxHours.value) };
    const ok=await change('projects',project.id?'update':'create',project.id?{id:project.id,...row}:row);
    if (ok && project.id && location.hash.startsWith('#/projekt/')) location.hash=projectHref(row);
    return ok;
  },project.id?[button('Slet projekt', async()=>{
    if (confirm('Slet projektet? Idéer og links flyttes til Uden projekt.') && await change('projects','delete',{id:project.id})) {
      dialog().close(); if(location.hash.startsWith('#/projekt/')) location.hash='#/overblik';
    }
  })]:[]);
}

export function linkForm(link={}) {
  const url=input(link.url,{required:true,type:'url',placeholder:'https://'});
  const title=input(link.title,{maxLength:200});
  const project=select(projectNames(),link.project_id||'');
  const type=select(linkTypes,link.type||'live');
  const favorite=el('input',{type:'checkbox',checked:!!link.is_favorite});
  const annotation=area(link.note);
  const proposed=el('div',{class:'row'});
  const suggest=()=>{const p=suggestProject(url.value,store.projects,store.links);proposed.replaceChildren(...(p&&p.id!==project.value?[button('Vælg '+p.name,()=>{project.value=p.id;suggest();})]:[]));};
  url.addEventListener('input',suggest);project.addEventListener('change',suggest);suggest();
  const order=input(link.sort_order??0,{type:'number',step:1,required:true});
  url.addEventListener('input',()=>url.setCustomValidity(''));
  url.addEventListener('blur',()=>{ if(!title.value)title.value=allowedUrl(url.value)?.hostname??''; });
  formDialog(link.id?'Rediger link':'Nyt link',[field('URL',url),field('Titel',title),field('Projekt',project),proposed,field('Type',type),field('Favorit',favorite),field('Notat',annotation),field('Sortering',order)],async()=>{
    const target=allowedUrl(url.value);
    if(!target){url.setCustomValidity('Brug en gyldig adresse med http:// eller https://.');url.reportValidity();return false;}
    const row={url:target.href,title:title.value.trim()||target.hostname,project_id:project.value||null,type:type.value,is_favorite:favorite.checked,note:annotation.value,sort_order:Number(order.value)};
    return change('links',link.id?'update':'create',link.id?{id:link.id,...row}:{...row,client_id:crypto.randomUUID()});
  },link.id?[button('Slet link',async()=>{if(confirm('Slet linket?')&&await change('links','delete',{id:link.id}))dialog().close();})]:[]);
}
function external(link,label) {
  const url=allowedUrl(link.url);
  if (!url) return el('span',{},label);
  return el('a',{href:url.href,target:'_blank',rel:'noopener noreferrer',class:'touch',
    onclick:()=>void change('links','update',{id:link.id,last_opened_at:new Date().toISOString()},{render:false})},label);
}
function linkRow(link) {
  const prefix=['admin','database'].includes(link.type)?'🔒 ':'';
  return el('article',{class:'item row'},el('div',{class:'grow'},external(link,prefix+link.title),el('small',{class:'muted block'},allowedUrl(link.url)?.hostname||'')),
    button(link.is_favorite?'★':'☆',()=>change('links','update',{id:link.id,is_favorite:!link.is_favorite}),{'aria-label':'Skift favorit'}),
    button('Kopiér',async()=>{try{await navigator.clipboard.writeText(link.url);notice('Link kopieret.');}catch{notice('Linket kunne ikke kopieres.');}}),
    button('Rediger',()=>linkForm(link)),
    button(link.is_archived?'Gendan':'Arkivér',()=>change('links','update',{id:link.id,is_archived:!link.is_archived})));
}

function groupLinks(links, options, key) {
  return Object.entries(options).flatMap(([value,label])=>{
    const rows=links.filter(link=>link[key]===value||(!link[key]&&!value)).map(linkRow);
    return rows.length?[el('section',{class:'stack'},heading(2,label),rows)]:[];
  });
}

let favoritesExpanded = false;

function favoritesView() {
  const links = store.links.filter(link => link.is_favorite && !link.is_archived).sort(bySort);
  if (!links.length) return null;

  const projects = new Map(store.projects.map(project => [project.id, project]));
  const linkList = entries => el('ul', { class: 'favorite-list' }, entries.map(link => {
    const project = projects.get(link.project_id);
    const label = project?.name || allowedUrl(link.url)?.hostname;
    const title = el('span', { class: 'favorite-title' }, link.title);
    const detail = label && label !== link.title ? el('small', { class: 'muted' }, label) : null;
    const arrow = el('span', { class: 'favorite-arrow', 'aria-hidden': 'true' }, '\u2197');
    const shortcut = external(link, [el('span', { class: 'favorite-copy' }, title, detail), arrow]);
    shortcut.classList.add('favorite-link');
    return el('li', {}, shortcut);
  }));

  const secondary = links.slice(4);
  const more = secondary.length ? el('details', { class: 'favorite-more', open: favoritesExpanded,
    ontoggle: event => { favoritesExpanded = event.currentTarget.open; } },
  el('summary', {}, 'Vis alle ' + links.length + ' favoritter'), linkList(secondary)) : null;
  return el('section', { class: 'favorite-section stack', 'aria-labelledby': 'favorites-title' },
    el('h2', { id: 'favorites-title' }, 'Favoritlinks'), linkList(links.slice(0, 4)), more);
}

function overview() {
  const active = activeProjects();
  const projects = active.filter(project => !filters.kind || project.kind === filters.kind);
  const checks = new Map(active.filter(project => project.status_url).map(project => [project.id, loadSiteChecks(project)]));
  return [reminders(),favoritesView(),siteOverview(active,checks,projectHref,redraw),
    el('section',{class:'stack'},el('div',{class:'row'},heading(2,'Projekter'),button('Nyt projekt',()=>projectForm()),select({'':'Alle typer',...kinds},filters.kind,event=>{filters.kind=event.target.value;redraw();})),
      projects.length?el('div',{class:'grid'},projects.map(project=>{
        const live=store.links.filter(l=>l.project_id===project.id&&l.type==='live'&&!l.is_archived).sort(bySort)[0];
        const count=store.ideas.filter(i=>i.project_id===project.id&&openIdea(i)).length;
        return el('article',{class:'panel stack'},el('div',{class:'row'},el('a',{href:projectHref(project),class:'touch grow'},[project.emoji,project.name].filter(Boolean).join(' ')),live?external(live,'↗'):null),el('small',{class:'muted'},projectStatuses[project.status]+' · '+count+' åbne idéer'),project.next_task?el('p',{},project.next_task):null,siteStatus(project,{checks:checks.get(project.id)}));
      })):el('p',{class:'muted'},'Ingen projekter i denne visning.')),...overviewIdeas()];
}

function projectView(slug) {
  const project=store.projects.find(p=>p.slug===slug);
  if (!project) return [heading(1,'Projektet findes ikke'),el('a',{href:'#/overblik'},'Til overblik')];
  const next=input(project.next_task,{onblur:event=>{if(event.target.value!==(project.next_task||''))void change('projects','update',{id:project.id,next_task:event.target.value},{render:false});}});
  return [heading(1,[project.emoji,project.name].filter(Boolean).join(' ')),
    el('p',{class:'muted'},kinds[project.kind]+' · '+projectStatuses[project.status]),project.description?el('p',{},project.description):null,
    el('div',{class:'row'},button('Rediger',()=>projectForm(project)),
      button(project.status==='archived'?'Gendan':'Arkivér',()=>change('projects','update',{id:project.id,status:project.status==='archived'?'active':'archived'})),
      button('Nyt link',()=>linkForm({project_id:project.id}))),field('Næste opgave',next),siteStatus(project,{detail:true}),
    ...groupLinks(store.links.filter(link=>link.project_id===project.id&&!link.is_archived).sort(bySort),linkTypes,'type'),projectIdeas(project)];
}

const expandedLinkProjects = new Set();
function rememberLinkProject(group) {
  const id = group.dataset.projectId;
  if (group.open) expandedLinkProjects.add(id);
  else expandedLinkProjects.delete(id);
}

function linkProjectGroup(id, name, links) {
  return el('details', { class: 'link-project', 'data-project-id': id, open: expandedLinkProjects.has(id),
    ontoggle: event => {
      if (event.currentTarget.isConnected) rememberLinkProject(event.currentTarget);
    },
  }, el('summary', {}, el('span', { class: 'link-project-heading' },
    el('strong', {}, name), el('small', { class: 'muted' }, links.length + (links.length === 1 ? ' link' : ' links')))),
  el('div', { class: 'link-project-items stack' },
    links.length ? links.map(linkRow) : el('p', { class: 'muted' }, 'Ingen links endnu.')));
}

function linksView() {
  const results = el('div', { class: 'stack' });
  function draw() {
    results.querySelectorAll('.link-project').forEach(rememberLinkProject);
    const needle = filters.search.trim().toLowerCase();
    const filtered = Boolean(needle || filters.favorite || filters.linkType || filters.archived);
    const groups = new Map();
    for (const link of store.links) {
      if (Boolean(link.is_archived) !== filters.archived || (filters.favorite && !link.is_favorite) ||
          (filters.linkType && link.type !== filters.linkType) ||
          ![link.title, link.url, link.note].some(value => (value || '').toLowerCase().includes(needle))) continue;
      const id = link.project_id || '';
      if (!groups.has(id)) groups.set(id, []);
      groups.get(id).push(link);
    }
    const compare = filters.linkSort === 'time'
      ? (a, b) => (b.last_opened_at || '').localeCompare(a.last_opened_at || '') || bySort(a, b)
      : filters.linkSort === 'alpha' ? (a, b) => a.title.localeCompare(b.title, 'da') : bySort;
    const sections = [];
    for (const project of [...store.projects].sort(bySort)) {
      const links = groups.get(project.id) || [];
      if (links.length || !filtered) sections.push(linkProjectGroup(project.id, project.name, links.sort(compare)));
    }
    const unassigned = groups.get('');
    if (unassigned?.length) sections.push(linkProjectGroup('', 'Uden projekt', unassigned.sort(compare)));
    results.replaceChildren(...(sections.length ? sections : [el('p', { class: 'muted' }, 'Ingen links fundet.')]));
  }

  draw();
  const sorting = select({ group: 'Standard', time: 'Senest åbnet', alpha: 'A–Å' }, filters.linkSort, event => {
    filters.linkSort = event.target.value;
    draw();
  });
  sorting.setAttribute('aria-label', 'Sortér links i hvert projekt');
  return [el('div', { class: 'row' }, button('Nyt link', () => linkForm()), button('Importér', importLinks),
    input(filters.search, { type: 'search', placeholder: 'Søg i links', 'aria-label': 'Søg i links', oninput: event => { filters.search = event.target.value; draw(); } }),
    select({ '': 'Alle linktyper', ...linkTypes }, filters.linkType, event => { filters.linkType = event.target.value; draw(); }),
    sorting,
    field('Kun favoritter', el('input', { type: 'checkbox', checked: filters.favorite, onchange: event => { filters.favorite = event.target.checked; draw(); } })),
    field('Arkiverede links', el('input', { type: 'checkbox', checked: filters.archived, onchange: event => { filters.archived = event.target.checked; draw(); } }))), results];
}

function projectSettings() {
  const projects=[...store.projects].sort(bySort);
  const reorder=async (project,index)=>{
    const rows=projects.filter(item=>item.id!==project.id);
    rows.splice(index,0,project);
    for(const [order,row] of rows.entries()){
      if(row.sort_order!==order) await change('projects','update',{id:row.id,sort_order:order},{render:false});
    }
    redraw();
  };
  const review=select({14:'14 dage',30:'30 dage',60:'60 dage'},localStorage.getItem('idehub-review-days')||'30',e=>localStorage.setItem('idehub-review-days',e.target.value));
  const theme=select({system:'System',light:'Lyst',dark:'Mørkt'},localStorage.getItem('idehub-theme')||'system',e=>{localStorage.setItem('idehub-theme',e.target.value);document.documentElement.dataset.theme=e.target.value;});
  return el('section',{class:'stack'},field('Gense idéer efter',review),field('Tema',theme),heading(2,'Projekter'),button('Nyt projekt',()=>projectForm()),projects.map((p,index)=>el('div',{
    class:'row item',draggable:true,ondragstart:event=>event.dataTransfer.setData('text/plain',p.id),ondragover:event=>event.preventDefault(),
    ondrop:event=>{event.preventDefault();const dragged=projects.find(row=>row.id===event.dataTransfer.getData('text/plain'));if(dragged&&dragged!==p)void reorder(dragged,index);}
  },el('a',{href:projectHref(p),class:'grow touch'},p.name),el('small',{},projectStatuses[p.status]),
    button('↑',()=>reorder(p,index-1),{disabled:index===0,'aria-label':'Flyt op'}),button('↓',()=>reorder(p,index+1),{disabled:index===projects.length-1,'aria-label':'Flyt ned'}))));
}
export function workspace(page,id) {
  if (page !== 'links') expandedLinkProjects.clear();
  if(page!=='ide')resetIdeaVisit();
  if(page==='ide')return ideaView(id);
  if(page==='ideer')return ideasView(id);
  if (page==='overblik') return overview();
  if (page==='projekt') return projectView(id);
  if (page==='links') return linksView();
  if (page==='mere') return [projectSettings(),el('section',{class:'stack'},heading(2,'Offline'),el('p',{},store.pending.length+' ændringer venter'),button('Synk nu',async()=>{try{await store.sync();redraw();}catch{notice('Synkronisering kræver forbindelse.');}}),store.failed.length?heading(3,'Fejlede ændringer'):null,store.failed.map(job=>el('div',{class:'row item'},el('span',{},job.error),button('Prøv igen',()=>store.handleFailure(job.key,true)),button('Kassér',()=>store.handleFailure(job.key,false))))),el('section',{class:'stack'},heading(2,'Import og backup'),el('div',{class:'row'},button('Importér bogmærker',importLinks),button('Eksportér alt (JSON)',exportBackup),button('Importér JSON',backupDialog)))];
  return [];
}
