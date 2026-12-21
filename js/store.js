import { supabase } from './supabase.js';
import { accountRecord } from './lib/idb.js';

import { removeIdeaFiles } from './components/attachments.js';
const tables=['projects','links','ideas'];
const empty=()=>({base:{projects:[],links:[],ideas:[]},pending:[],failed:[]});
const defaults={
  projects:{kind:'website',status:'idea',sort_order:0,keywords:[]},
  links:{type:'live',sort_order:0,is_favorite:false,is_archived:false},
  ideas:{title:'',body:'',status:'new',tags:[],priority:2,pinned:false,reminder_done:false},
};
let writeQueue=Promise.resolve();
let flushing=null;
const serial=(uid,action)=>{
  if(navigator.locks)return navigator.locks.request('idehub-data-'+uid,action);
  const next=writeQueue.then(action);
  writeQueue=next.catch(()=>{});
  return next;
};
const optimistic=(rows,{op,row})=>{
  if(op==='delete')return rows.filter(item=>item.id!==row.id);
  if(rows.some(item=>item.id===row.id))return rows.map(item=>item.id===row.id?{...item,...row}:item);
  return op==='create'?[...rows,row]:rows;
};

export const store={
  userId:'',projects:[],links:[],ideas:[],pending:[],failed:[],
  async admitted(uid){return (await accountRecord(uid))?.admitted === true;},
  async revoke(uid){await serial(uid,async()=>{const record=await accountRecord(uid);if(record){record.admitted=false;await accountRecord(uid,record);}});},
  async open(uid,online=true,updated=()=>{}){
    if(this.userId!==uid)this.close();
    this.userId=uid;
    this.updated=updated;
    const record=await serial(uid,async()=>{
      const saved=await accountRecord(uid);
      const value=saved||empty();
      if(online&&value.admitted!==true){value.admitted=true;await accountRecord(uid,value);}
      return value;
    });
    this.show(uid,record);
    if(online)this.sync().catch(()=>{});
  },
  close(){
    this.userId='';
    this.updated=null;
    this.show('',empty());
  },
  show(uid,record){
    if(uid!==this.userId)return;
    for(const table of tables){
      const changes=[...record.pending,...record.failed].filter(change=>change.table===table).sort((a,b)=>a.when-b.when);
      this[table]=changes.reduce(optimistic,record.base[table]);
    }
    this.pending=record.pending;
    this.failed=record.failed;
  },
  async mutate(table,op,fields){
    const uid=this.userId;
    if(!uid||!tables.includes(table)||!['create','update','delete'].includes(op))throw Error('Ugyldig ændring.');
    const time=new Date().toISOString();
    const row=op==='create'?{created_at:time,last_viewed_at:time,updated_at:time,...defaults[table],id:crypto.randomUUID(),...fields,user_id:uid}
      :op==='update'?{...fields,updated_at:time}:fields;
    if(op==='create'&&table!=='projects')row.client_id ||= crypto.randomUUID();
    await serial(uid,async()=>{
      const record=await accountRecord(uid)||empty();
      record.pending.push({key:crypto.randomUUID(),when:Date.now(),table,op,row});
      await accountRecord(uid,record);
      this.show(uid,record);
    });
    if(navigator.onLine)this.sync().catch(()=>{});
  },
  async fetchRows(uid){
    const entries=await Promise.all(tables.map(async name=>{
      const rows=[];
      for(let start=0;;start+=500){
        const {data,error}=await supabase.from('hub_'+name).select('*').eq('user_id',uid).order('id').range(start,start+499);
        if(error)throw error;
        rows.push(...data);
        if(data.length<500)return [name,rows];
      }
    }));
    return Object.fromEntries(entries);
  },
  async refresh(){
    const uid=this.userId;
    if(!uid||!navigator.onLine)return;
    await serial(uid,async()=>{
      const record=await accountRecord(uid)||empty();
      record.base=await this.fetchRows(uid);
      await accountRecord(uid,record);
      this.show(uid,record);
    });
  },
  sync(){
    if(!this.userId||!navigator.onLine)return Promise.resolve();
    if(flushing?.uid===this.userId)return flushing.promise;
    const uid=this.userId;
    const run={uid,promise:null};
    run.promise=serial(uid,async()=>{
      let record=await accountRecord(uid)||empty();
      try{
        while(uid===this.userId&&navigator.onLine&&record.pending.length){
          const job=record.pending[0];
          const remote=supabase.from('hub_'+job.table);
          let response;
          if(job.op==='create'){
            const {last_viewed_at,...other}=job.row;
            const data=job.table==='ideas'?job.row:other;
            response=await remote.upsert(data,{onConflict:job.table==='projects'?'id':'client_id'});
          }else if(job.op==='delete'){
            if(job.table==='ideas')await removeIdeaFiles(job.row.id);
            response=await remote.delete().eq('id',job.row.id);
          }
          else{
            const {id,...patch}=job.row;
            response=await remote.update(patch).eq('id',id);
          }
          if(response.error){
            if(![400,403,404,409,422].includes(response.status))break;
            record.failed.push({...job,error:response.error.message});
          }else record.base[job.table]=optimistic(record.base[job.table],job);
          record.pending.shift();
          await accountRecord(uid,record);
          this.show(uid,record);
        }
        if(uid===this.userId&&navigator.onLine){
          record.base=await this.fetchRows(uid);
          await accountRecord(uid,record);
        }
      }finally{
        this.show(uid,record);
        if(uid===this.userId)this.updated?.();
      }
    }).finally(()=>{if(flushing===run)flushing=null;});
    flushing=run;
    return run.promise;
  },
  async handleFailure(key,retry){
    const uid=this.userId;
    if(!uid)return;
    await serial(uid,async()=>{
      const record=await accountRecord(uid)||empty();
      const entry=record.failed.find(job=>job.key===key);
      if(!entry)return;
      record.failed=record.failed.filter(job=>job.key!==key);
      if(retry)record.pending.push(entry);
      await accountRecord(uid,record);
      this.show(uid,record);
    });
    if(retry)await this.sync();
    this.updated?.();
  },
};
