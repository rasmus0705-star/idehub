import { el, field, button, notice } from './dom.js';
import { store } from './store.js';
import { ideaStatuses, openIdea, allowedUrl } from './lib/labels.js';
import { suggestProject } from './lib/suggest.js';
import { change, formDialog, select, input, area, projectNames, linkForm } from './workspace.js';

import { dateChip, displayDate, fromDateTime, later, localDateTime } from './components/date-chip.js';

import { attachmentsView } from './components/attachments.js';

const ideasFilters={ search:'',project:'',status:'open',tag:'',pinned:false,sort:'updated' };
const title=idea=>idea.title||idea.body?.trim().split('\n')[0]||'Notat uden titel';
const tags=()=>[...new Set(store.ideas.flatMap(idea=>idea.tags||[]))].sort((a,b)=>a.localeCompare(b,'da'));
const tagsOf=text=>[...new Set(text.split(',').map(s=>s.trim()).filter(Boolean))];
const now=()=>new Date().toISOString();
let lastViewedId=null;

function relative(iso) {
  const days=Math.round((new Date(iso).getTime()-Date.now())/86400000);
  return new Intl.RelativeTimeFormat('da',{numeric:'auto'}).format(days,'day');
}
function setStatus(idea,status){return change('ideas','update',{id:idea.id,status});}
function ideaRow(idea) {
  const parent=store.projects.find(p=>p.id===idea.project_id);
  let start;
  return el('article',{class:'row item',
    ontouchstart:event=>{start=event.touches[0]?.clientX;},
    ontouchend:event=>{const delta=event.changedTouches[0]?.clientX-start;if(Math.abs(delta)>90&&openIdea(idea))void setStatus(idea,delta>0?'done':'dropped');}
  },el('div',{class:'grow'},el('a',{href:'#/ide/'+encodeURIComponent(idea.id),class:'touch'},title(idea)),
    el('small',{class:'muted block'},[idea.pinned?'Fastgjort':null,parent?.name||'Indbakke',ideaStatuses[idea.status],...(idea.tags||[]),relative(idea.updated_at)].filter(Boolean).join(' · '))),
    openIdea(idea)?[button('Færdig',()=>setStatus(idea,'done')),button('Drop',()=>setStatus(idea,'dropped'))]:null);
}
export function quickNote({projectId='',text=''}={}) {
  const content=area(text);
  content.required=true;
  const project=select({...projectNames(),'':'Indbakke'},projectId);
  const suggestion=el('div',{class:'row'});
  let reminder=null;
  const dates=el('div',{class:'stack'});
  function suggest() {
    const proposed=suggestProject(content.value,store.projects,store.links);
    const url=allowedUrl(content.value.trim());
    const chip=dateChip(content.value,{title:content.value.split('\n')[0].slice(0,80),onRemind:date=>{reminder=date;notice('Påmindelse valgt: '+displayDate(date));}});
    dates.replaceChildren(...(chip?[chip]:[]));
    suggestion.replaceChildren(...[
      proposed&&proposed.id!==project.value?button('Vælg '+proposed.name,()=>{project.value=proposed.id;suggest();}):null,
      url?button('Gem som link',()=>linkForm({url:url.href,project_id:project.value||null})):null,
    ].filter(Boolean));
  }
  content.addEventListener('input',suggest);
  project.addEventListener('change',suggest);
  const id=crypto.randomUUID();
  const form=formDialog('Hurtigt notat',[field('Notat',content),field('Projekt',project),suggestion,dates],()=>{
    const [first,...rest]=content.value.trim().split(/\r?\n/);
    if(!first){notice('Skriv et notat.');return false;}
    const short=first.slice(0,80);
    const body=[first.slice(80).trimStart(),...rest].filter((line,index)=>index>0||line).join('\n');
    return change('ideas','create',{id,client_id:id,title:short,body,project_id:project.value||null,remind_at:reminder?.toISOString()||null});
  });
  form.addEventListener('keydown',event=>{if(event.key==='Enter'&&(event.ctrlKey||event.metaKey)){event.preventDefault();form.requestSubmit();}});
  suggest();
}

export function dueIdeas(){return store.ideas.filter(idea=>idea.remind_at&&!idea.reminder_done&&new Date(idea.remind_at)<=new Date()).sort((a,b)=>a.remind_at.localeCompare(b.remind_at));}
export function reminders(){const due=dueIdeas();return due.length?el('section',{class:'stack'},el('h2',{},'Påmindelser'),due.map(idea=>{const selected=input('',{type:'datetime-local',onchange:e=>{const date=fromDateTime(e.target.value);if(date)void change('ideas','update',{id:idea.id,remind_at:date.toISOString(),reminder_done:false});}});return el('article',{class:'row item'},el('a',{href:'#/ide/'+idea.id,class:'grow touch'},title(idea)),button('Færdig',()=>change('ideas','update',{id:idea.id,reminder_done:true})),el('details',{},el('summary',{},'Udsæt'),el('div',{class:'row'},...[1,7].map(days=>button(days===1?'1 dag':'1 uge',()=>change('ideas','update',{id:idea.id,remind_at:later(days).toISOString(),reminder_done:false}))),field('Vælg dato',selected))));})):null;}
export function overviewIdeas() {
  const inbox=store.ideas.filter(idea=>!idea.project_id).length;
  const interval=Number(localStorage.getItem('idehub-review-days')||30);
  const threshold=Date.now()-interval*86400000;
  const review=store.ideas.filter(i=>['new','considering'].includes(i.status)&&new Date(i.last_viewed_at).getTime()<threshold)
    .sort((a,b)=>a.last_viewed_at.localeCompare(b.last_viewed_at)).slice(0,5);
  return [inbox?el('section',{class:'panel'},el('h2',{},'Indbakke'),el('p',{},inbox+' idéer uden projekt'),el('a',{href:'#/ideer/indbakke',class:'touch'},'Sortér')):null,
    review.length?el('section',{class:'stack'},el('h2',{},'Gense'),review.map(idea=>el('div',{class:'item row'},
      el('a',{href:'#/ide/'+idea.id,class:'grow touch'},title(idea)),
      button('Stadig relevant',()=>change('ideas','update',{id:idea.id,last_viewed_at:now()})),
      select(ideaStatuses,idea.status,event=>setStatus(idea,event.target.value)),button('Drop',()=>setStatus(idea,'dropped'))))):null];
}
export function projectIdeas(project) {
  const rows=store.ideas.filter(i=>i.project_id===project.id);
  const closed=rows.filter(i=>!openIdea(i));
  return el('section',{class:'stack'},el('h2',{},'Idéer'),button('Ny idé',()=>quickNote({projectId:project.id})),rows.filter(openIdea).map(ideaRow),
    closed.length?el('details',{},el('summary',{},'Færdige/droppede'),closed.map(ideaRow)):null);
}
export function ideasView(id) {
  if(id==='indbakke') ideasFilters.project='inbox';
  const results=el('div',{class:'stack'});
  function draw(){
    const {search,status,tag,project,pinned,sort}=ideasFilters;
    const find=search.trim().toLowerCase();
    const rows=store.ideas.filter(idea=>(status===''||(status==='open'?openIdea(idea):idea.status===status))
      &&(!project||(project==='inbox'?!idea.project_id:idea.project_id===project))&&(!tag||idea.tags.includes(tag))
      &&(!pinned||idea.pinned)&&[idea.title,idea.body,...idea.tags].some(value=>(value||'').toLowerCase().includes(find)));
    const order=(a,b)=>Number(b.pinned)-Number(a.pinned)||(sort==='priority'?a.priority-b.priority:0)
      || b[sort==='created'?'created_at':'updated_at'].localeCompare(a[sort==='created'?'created_at':'updated_at']);
    results.replaceChildren(...(rows.length?rows.sort(order).map(ideaRow):[el('p',{class:'muted'},'Ingen idéer fundet.')]));
  }
  const filter=(key,options)=>select(options,ideasFilters[key],e=>{ideasFilters[key]=e.target.value;draw();});
  draw();
  const projects={'':'Alle projekter',inbox:'Indbakke',...Object.fromEntries(store.projects.map(p=>[p.id,p.name]))};
  return [el('div',{class:'row'},button('Hurtigt notat',()=>quickNote()),
    input(ideasFilters.search,{type:'search',placeholder:'Søg i idéer','aria-label':'Søg i idéer',oninput:event=>{ideasFilters.search=event.target.value;draw();}}),
    filter('status',{'':'Alle statusser',open:'Alle åbne',...ideaStatuses}),filter('project',projects),
    filter('tag',{'':'Alle tags',...Object.fromEntries(tags().map(tag=>[tag,tag]))}),
    filter('sort',{updated:'Senest ændret',created:'Oprettet',priority:'Prioritet'}),
    field('Fastgjorte',el('input',{type:'checkbox',checked:ideasFilters.pinned,onchange:event=>{ideasFilters.pinned=event.target.checked;draw();}}))),results];
}
export function resetIdeaVisit(){lastViewedId=null;}
export function ideaView(id) {
  const idea=store.ideas.find(row=>row.id===id);
  if(!idea)return [el('p',{},'Idéen findes ikke.'),el('a',{href:'#/ideer'},'Til idéer')];
  if(lastViewedId!==id){lastViewedId=id;void change('ideas','update',{id,last_viewed_at:now()},{render:false});}
  const name=input(idea.title,{maxLength:200});
  const body=area(idea.body);
  const project=select({...projectNames(),'':'Indbakke'},idea.project_id||'');
  const status=select(ideaStatuses,idea.status);
  const priority=select({1:'Høj',2:'Normal',3:'Lav'},String(idea.priority));
  const labels=input(idea.tags.join(', '),{list:'idea-tags'});
  const pinned=el('input',{type:'checkbox',checked:idea.pinned});
  const remind=input(localDateTime(idea.remind_at),{type:'datetime-local'});
  const dateArea=el('div',{});
  const saveStatus=el('small',{role:'status'},'Gemt');
  const fields={title:name,body,project_id:project,status,priority,tags:labels,pinned};
  let timer;
  let previous=JSON.stringify(Object.fromEntries(Object.entries(fields).map(([key,node])=>[key,node.type==='checkbox'?node.checked:node.value])));
  let saving=Promise.resolve();
  const collect=()=>Object.fromEntries(Object.entries(fields).map(([key,node])=>[key,node.type==='checkbox'?node.checked:node.value]));
  const save=()=>{
    clearTimeout(timer);
    const values=collect();
    const snapshot=JSON.stringify(values);
    if(snapshot===previous)return;
    previous=snapshot;
    saveStatus.textContent='Gemmer…';
    saving=saving.then(async()=>{
      const ok=await change('ideas','update',{...values,id,project_id:values.project_id||null,priority:Number(values.priority),tags:tagsOf(values.tags)},{render:false});
      if(!ok&&previous===snapshot)previous='';
      saveStatus.textContent=ok?'Gemt':'Kunne ikke gemmes';
    });
  };
  const autosize=()=>{body.style.height='auto';body.style.height=Math.max(100,body.scrollHeight)+'px';};
  requestAnimationFrame(autosize);
  body.addEventListener('input',autosize);
  function setReminder(date){remind.value=localDateTime(date);void change('ideas','update',{id,remind_at:date?.toISOString()||null,reminder_done:false},{render:false});}
  function drawDate(){const chip=dateChip(name.value+'\n'+body.value,{id,title:name.value||title(idea),onRemind:setReminder});dateArea.replaceChildren(...(chip?[chip]:[]));}
  remind.addEventListener('change',()=>{const date=fromDateTime(remind.value);if(date||!remind.value)setReminder(date);else notice('Tidspunktet findes ikke i dansk tid.');});
  name.addEventListener('input',drawDate);body.addEventListener('input',drawDate);drawDate();
  for(const node of Object.values(fields)){
    node.addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(save,800);});
    node.addEventListener('blur',save);
  }
  return [el('a',{href:'#/ideer',class:'touch'},'Til idéer'),field('Titel',name),field('Tekst',body),dateArea,field('Projekt',project),field('Status',status),
    field('Prioritet',priority),field('Tags (adskilt med komma)',labels),el('datalist',{id:'idea-tags'},tags().map(value=>el('option',{value}))),
    field('Fastgjort',pinned),attachmentsView(idea,store.userId),el('section',{class:'stack panel'},el('h2',{},'Påmind mig'),field('Dato og tid (dansk tid)',remind),el('div',{class:'row'},button('I morgen kl. 9',()=>setReminder(later(1))),button('Om en uge',()=>setReminder(later(7))),button('Ryd',()=>setReminder(null)))),el('div',{class:'row'},saveStatus,button('Slet',async()=>{if(confirm('Slet idéen?')){clearTimeout(timer);await saving;if(await change('ideas','delete',{id}))location.hash='#/ideer';}}))];
}
