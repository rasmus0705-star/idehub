import { supabase } from '../supabase.js';
import { el, field, button, notice } from '../dom.js';

const bucket=()=>supabase.storage.from('hub-attachments');
const MAX_BYTES=10*1024*1024;
const types=new Set(['image/jpeg','image/png','image/webp','image/gif','image/avif','image/bmp','image/heic','image/heif']);

async function prepare(file) {
  if(file.type==='application/pdf'||/\.pdf$/i.test(file.name)){
    if(file.size>MAX_BYTES)throw Error('En PDF må højst fylde 10 MB.');
    if(await file.slice(0,5).text()!=='%PDF-')throw Error('Filen er ikke en gyldig PDF.');
    return {data:file,name:file.name,type:'application/pdf'};
  }
  if(!types.has(file.type))throw Error('Vælg et billede eller en PDF.');
  const bitmap=await createImageBitmap(file);
  const ratio=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(bitmap.width*ratio));
  canvas.height=Math.max(1,Math.round(bitmap.height*ratio));
  try{
    const context=canvas.getContext('2d',{alpha:false});
    context.fillStyle='#fff';
    context.fillRect(0,0,canvas.width,canvas.height);
    context.drawImage(bitmap,0,0,canvas.width,canvas.height);
    const data=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.8));
    if(!data||data.size>MAX_BYTES)throw Error('Billedet kunne ikke klargøres.');
    return {data,name:file.name.replace(/\.[^.]*$/,'')+'.jpg',type:'image/jpeg'};
  }finally{bitmap.close();}
}

export async function listAttachments(ideaId){
  const {data,error}=await supabase.from('hub_attachments').select('*').eq('idea_id',ideaId).order('created_at');
  if(error)throw error;
  return data;
}

export async function removeIdeaFiles(ideaId){
  const rows=await listAttachments(ideaId);
  if(!rows.length)return;
  const {error}=await bucket().remove(rows.map(row=>row.storage_path));
  if(error)throw error;
}

async function download(row){
  const {data,error}=await bucket().download(row.storage_path);
  if(error)throw error;
  return URL.createObjectURL(new Blob([data],{type:row.mime_type}));
}

export function attachmentsView(idea,userId){
  const list=el('div',{class:'stack'});
  const file=el('input',{type:'file',accept:'image/*,application/pdf',disabled:!navigator.onLine});
  const camera=el('input',{type:'file',accept:'image/*',capture:'environment',disabled:!navigator.onLine});
  const feedback=el('small',{role:'status'},navigator.onLine?'':'Kræver internet');
  const view=el('section',{class:'panel stack'},el('h2',{},'Vedhæftninger'),field('Vælg billede eller PDF',file),field('Tag et billede',camera),feedback,list);
  async function draw(){
    const rows=await listAttachments(idea.id);
    list.replaceChildren(...rows.map(row=>{
      const thumb=el('img',{alt:'',class:'attachment-preview',hidden:true});
      if(row.mime_type==='image/jpeg')download(row).then(url=>{if(thumb.isConnected){thumb.src=url;thumb.hidden=false;}setTimeout(()=>URL.revokeObjectURL(url),90000);}).catch(()=>{});
      return el('div',{class:'row item'},thumb,el('span',{class:'grow'},row.file_name),
        button('Åbn',async()=>{
          const tab=window.open('about:blank','_blank');
          if(tab)tab.opener=null;
          try{
            const url=await download(row);
            if(tab)tab.location.href=url;
            else el('a',{href:url,download:row.file_name}).click();
            setTimeout(()=>URL.revokeObjectURL(url),90000);
          }catch(error){tab?.close();notice(error.message||'Filen kunne ikke åbnes.');}
        }),
        button('Slet',async()=>{
          if(!confirm('Slet filen?'))return;
          try{
            const {error:storageError}=await bucket().remove([row.storage_path]);
            if(storageError)throw storageError;
            const {error}=await supabase.from('hub_attachments').delete().eq('id',row.id);
            if(error)throw error;
            await draw();
          }catch(error){notice(error.message||'Filen kunne ikke slettes.');}
        }));
    }));
  }
  async function upload(selected){
    if(!selected||!navigator.onLine)return;
    file.disabled=camera.disabled=true;
    feedback.textContent='Uploader…';
    try{
      const data=await prepare(selected);
      const safe=data.name.replace(/[^\p{L}\p{N}_.-]/gu,'_').slice(0,120);
      const id=crypto.randomUUID();
      const path=[userId,idea.id,id+'-'+safe].join('/');
      const {error:uploadError}=await bucket().upload(path,data.data,{contentType:data.type,upsert:false});
      if(uploadError)throw uploadError;
      const {error}=await supabase.from('hub_attachments').insert({id,idea_id:idea.id,storage_path:path,file_name:data.name,mime_type:data.type,size_bytes:data.data.size});
      if(error){
        if(error.code&&error.code!=='')await bucket().remove([path]);
        throw error;
      }
      feedback.textContent='Filen er vedhæftet.';
      await draw();
    }catch(error){feedback.textContent=error.message||'Filen kunne ikke vedhæftes.';}
    finally{file.disabled=camera.disabled=!navigator.onLine;file.value=camera.value='';}
  }
  file.addEventListener('change',()=>upload(file.files[0]));
  camera.addEventListener('change',()=>upload(camera.files[0]));
  if(navigator.onLine)draw().catch(error=>{feedback.textContent=error.message||'Filerne kunne ikke hentes.';});
  return view;
}
