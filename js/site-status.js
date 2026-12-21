import { supabase } from './supabase.js';
import { el } from './dom.js';
import { displayDate } from './components/date-chip.js';

const states={unknown:'Ikke tjekket',down:'Siden svarer ikke',stale:'Data kan være forældede',up:'Siden svarer'};
export function statusOf(project,check){
  if(!check)return 'unknown';
  if(!check.ok)return 'down';
  if(project.freshness_url&&(!check.freshness_at||Date.now()-Date.parse(check.freshness_at)>project.freshness_max_hours*3600000))return 'stale';
  return 'up';
}
function dot(project,check){
  const state=statusOf(project,check);
  const label=states[state]+(check?' · '+displayDate(check.checked_at):'');
  return el('span',{class:'site-dot '+state,title:label,'aria-label':label,role:'img'});
}
export function siteStatus(project,{detail=false}={}){
  if(!project.status_url)return null;
  const container=el('div',{class:detail?'panel stack':'row muted'});
  container.append(dot(project),el('small',{},states.unknown));
  if(!navigator.onLine)return container;
  void (async()=>{
    const {data,error}=await supabase.from('hub_site_checks').select('checked_at,ok,http_status,response_ms,freshness_at,error')
      .eq('project_id',project.id).order('checked_at',{ascending:false}).limit(detail?14:1);
    if(error){if(detail)container.append(el('small',{},'Status kunne ikke hentes.'));return;}
    const latest=data[0];
    const label=states[statusOf(project,latest)];
    const description=latest?['Tjekket '+displayDate(latest.checked_at),latest.response_ms==null?null:latest.response_ms+' ms',latest.freshness_at?'Data fra '+displayDate(latest.freshness_at):null].filter(Boolean).join(' · '):'';
    const row=el('div',{class:'row'},dot(project,latest),el('small',{class:'muted'},[label,description].filter(Boolean).join(' · ')));
    container.replaceChildren(...(detail?[el('h2',{},'Site-status'),row,latest?.error?el('small',{class:'muted'},latest.error):null,
      data.length?el('div',{class:'row','aria-label':'Seneste statustjek'},[...data].reverse().map(check=>dot(project,check))):null]:[row]).filter(Boolean));
  })().catch(()=>{});
  return container;
}
