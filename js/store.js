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

const networkLease=(uid,action)=>navigator.locks?navigator.locks.request('idehub-network-'+uid,action):action();
const isPermanent=response=>[400,403,404,409,422].includes(Number(response.status))||/^(22|23|42501)/.test(response.error?.code||'');
async function sendMutation(job){
  const remote=supabase.from('hub_'+job.table);
  if(job.op==='create'){
    const {last_viewed_at,...other}=job.row;
    return remote.upsert(job.table==='ideas'?job.row:other,{onConflict:job.table==='projects'?'id':'client_id'});
  }
  if(job.op==='delete'){
    if(job.table==='ideas'){
      try{await removeIdeaFiles(job.row.id);}
      catch(error){return {error,status:error.statusCode??error.status};}
    }
    return remote.delete().eq('id',job.row.id);
  }
  const {id,...patch}=job.row;
  return remote.update(patch).eq('id',id);
}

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
    await networkLease(uid,()=>this.refreshRemote(uid));
  },
  async refreshRemote(uid){
    const base=await this.fetchRows(uid);
    if(uid!==this.userId)return;
    await serial(uid,async()=>{
      const record=await accountRecord(uid)||empty();
      record.base=base;
      await accountRecord(uid,record);
      this.show(uid,record);
    });
  },
  sync(){
    const uid=this.userId;
    if(!uid||!navigator.onLine)return Promise.resolve();
    if(flushing?.uid===uid){flushing.requested=true;return flushing.promise;}
    const run={uid,requested:false,blocked:false,promise:null};
    run.promise=networkLease(uid,async()=>{
      try{
        while(uid===this.userId&&navigator.onLine){
          const job=(await accountRecord(uid))?.pending[0];
          if(!job)break;
          const response=await sendMutation(job);
          if(response.error&&!isPermanent(response)){run.blocked=true;break;}
          await serial(uid,async()=>{
            const record=await accountRecord(uid)||empty();
            record.pending=record.pending.filter(entry=>entry.key!==job.key);
            if(response.error)record.failed.push({...job,error:response.error.message});
            else record.base[job.table]=optimistic(record.base[job.table],job);
            await accountRecord(uid,record);
            this.show(uid,record);
          });
        }
        if(uid===this.userId&&navigator.onLine)await this.refreshRemote(uid);
      }catch(error){run.blocked=true;throw error;}
      finally{if(uid===this.userId)this.updated?.();}
    }).finally(()=>{
      if(flushing===run)flushing=null;
      if(run.requested&&!run.blocked&&uid===this.userId&&navigator.onLine){
        queueMicrotask(()=>this.sync().catch(()=>{}));
      }
    });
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
