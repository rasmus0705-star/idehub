import { el, field, button, notice } from './dom.js';
import { store } from './store.js';
import { input, area, select, formDialog, projectNames, change } from './workspace.js';
import { parseBookmarks, parseLinkList } from './lib/bookmarks.js';
import { allowedUrl, slugify } from './lib/labels.js';
import { suggestProject } from './lib/suggest.js';
import { supabase } from './supabase.js';
const columns={
  projects:'id name slug kind status emoji color description next_task keywords status_url freshness_url freshness_json_path freshness_max_hours sort_order created_at updated_at',
  links:'id project_id title url type is_favorite is_archived note sort_order last_opened_at client_id created_at updated_at',
  ideas:'id project_id title body status tags priority pinned remind_at reminder_done last_viewed_at client_id created_at updated_at',
};
const clean=(table,row)=>Object.fromEntries(columns[table].split(' ').filter(k=>Object.hasOwn(row,k)).map(k=>[k,row[k]]));
export async function exportBackup(){
  try{
    const {data:attachments,error}=await supabase.from('hub_attachments').select('id,idea_id,storage_path,file_name,mime_type,size_bytes,created_at');
    if(error)throw error;
    const data={version:1,attachments};
    for(const table of Object.keys(columns)) data[table]=store[table].map(row=>clean(table,row));
    const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
    const url=URL.createObjectURL(blob);
    el('a',{href:url,download:'idehub-backup-'+new Date().toISOString().slice(0,10)+'.json'}).click();
    setTimeout(()=>URL.revokeObjectURL(url),2000);
  }catch(error){notice(error.message||'Backup kunne ikke hentes.');}
}
export function backupDialog(){
  const file=el('input',{type:'file',accept:'application/json,.json'});
  const preview=el('p',{role:'status'});
  let rows;
  file.addEventListener('change',async()=>{
    rows=null;
    try{
      const data=JSON.parse(await file.files[0].text());
      if(data.version!==1)throw Error('Ukendt backupformat.');
      for(const table of Object.keys(columns)){
        if(!Array.isArray(data[table])||data[table].some(row=>!row||typeof row.id!=='string'))throw Error('Ugyldige rækker i '+table+'.');
      }
      if(data.links.some(link=>!allowedUrl(link.url)))throw Error('Backuppen indeholder et ugyldigt link.');
      rows=Object.fromEntries(Object.keys(columns).map(table=>[table,data[table].map(row=>clean(table,row))]));
      preview.textContent=rows.projects.length+' projekter, '+rows.links.length+' links og '+rows.ideas.length+' idéer. Backupfilen indeholder ingen vedhæftede filer.';
    }catch(error){preview.textContent=error.message||'Kunne ikke læse filen.';}
  });
  formDialog('Importér JSON-backup',[field('Backupfil',file),preview],async()=>{
    if(!rows){notice('Vælg en gyldig backup.');return false;}
    for(const [table,items] of Object.entries(rows)){
      for(let index=0;index<items.length;index+=200){
        const {error}=await supabase.from('hub_'+table).upsert(items.slice(index,index+200),{onConflict:'id'});
        if(error){notice(error.message);return false;}
      }
    }
    await store.refresh();
    notice('Backuppen er importeret.');
    dispatchEvent(new Event('idehub-refresh'));
    return true;
  });
}
export function importLinks(){
  const text=area();
  const file=el('input',{type:'file',accept:'.html,.htm,text/html'});
  const preview=el('div',{class:'stack'});
  let selections=[];
  function render(folders){
    selections=[];
    function renderFolder(folder,root=false){
      const defaultProject=suggestProject(folder.links.map(link=>link.url).join(' '),store.projects,store.links);
      const project=select({...projectNames(),new:'Nyt projekt'},defaultProject?.id||'');
      const name=input(root?'':folder.name,{placeholder:'Navn på nyt projekt',hidden:true});
      project.addEventListener('change',()=>{name.hidden=project.value!=='new';});
      const all=el('input',{type:'checkbox',checked:true});
      const entries=folder.links.map(link=>({link,tick:el('input',{type:'checkbox',checked:true})}));
      const children=folder.children.map(nested=>renderFolder(nested));
      all.addEventListener('change',()=>{for(const tick of tree.querySelectorAll('input[type=checkbox]'))tick.checked=all.checked;});
      selections.push({project,name,entries});
      const tree=el('details',{open:root||!!folder.links.length},el('summary',{},folder.name+' ('+entries.length+')'),
        field('Vælg i denne mappe og undermapper',all),field('Projekt',project),name,
        entries.map(({link,tick})=>field(link.title+' · '+new URL(link.url).hostname,tick)),children);
      return tree;
    }
    preview.replaceChildren(...folders.map(folder=>renderFolder(folder,true)));
  }
  file.addEventListener('change',async()=>{if(file.files[0])render(parseBookmarks(await file.files[0].text()));});
  text.addEventListener('input',()=>render([{name:'Indsat liste',links:parseLinkList(text.value),children:[]}]));
  formDialog('Importér links',[field('Bogmærkefil fra Chrome eller Edge',file),field('Eller indsæt links, ét pr. linje',text),preview],async()=>{
    const known=new Set(store.links.map(link=>allowedUrl(link.url)?.href));
    let imported=0,duplicates=0;
    for(const selection of selections){
      const batch=selection.entries.filter(entry=>entry.tick.checked).map(entry=>entry.link);
      const fresh=batch.filter(link=>{if(known.has(link.url)){duplicates++;return false;}known.add(link.url);return true;});
      if(!fresh.length)continue;
      let project=selection.project.value||null;
      if(project==='new'){
        const name=selection.name.value.trim().slice(0,80);
        const slug=slugify(name);
        if(!slug){notice('Skriv navn på det nye projekt.');return false;}
        project=store.projects.find(p=>p.slug===slug)?.id||crypto.randomUUID();
        if(!store.projects.some(p=>p.id===project)&&!await change('projects','create',{id:project,name,slug},{render:false}))return false;
      }
      for(const link of fresh){
        const ok=await change('links','create',{...link,project_id:project,client_id:crypto.randomUUID()},{render:false});
        if(!ok)return false;
        imported++;
      }
    }
    notice(imported+' links importeret · '+duplicates+' dubletter sprunget over.');
    dispatchEvent(new Event('idehub-refresh'));
    return true;
  });
}
