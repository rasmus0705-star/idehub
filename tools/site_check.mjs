import https from 'node:https';
import dns from 'node:dns/promises';
import { isIP } from 'node:net';
import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';

const LIMIT=8*1024*1024;
const MAX_REQUEST_MS=10000;
function publicIPv4(address){
  const [a,b,c]=address.split('.').map(Number);
  return a>0&&a<224&&a!==10&&a!==127
    &&!(a===100&&b>=64&&b<=127)&&!(a===169&&b===254)&&!(a===172&&b>=16&&b<=31)
    &&!(a===192&&(b===168||b===0||b===88&&c===99))
    &&!(a===198&&(b===18||b===19||b===51&&c===100))&&!(a===203&&b===0&&c===113);
}
function target(address){
  const url = new URL(address);
  if(url.protocol!=='https:'||url.port||url.username||url.password||isIP(url.hostname)||!url.hostname.includes('.')){
    throw Error('Adressen skal bruge offentligt HTTPS på standardporten.');
  }
  return url;
}
async function resolvePublic(hostname,signal){
  let abort;
  try{
    const records=await Promise.race([
      dns.lookup(hostname,{family:4,all:true}),
      new Promise((_,reject)=>{abort=()=>reject(signal.reason);if(signal.aborted)abort();else signal.addEventListener('abort',abort,{once:true});}),
    ]);
    if(!records.length||records.some(record=>!publicIPv4(record.address)))throw Error('Adressen peger ikke på et offentligt IPv4-net.');
    return records[0].address;
  }finally{if(abort)signal.removeEventListener('abort',abort);}
}
async function request(address,{body=false,depth=0,signal=AbortSignal.timeout(MAX_REQUEST_MS)}={}){
  const url=target(address);
  const ip=await resolvePublic(url.hostname,signal);
  const result=await new Promise((resolve,reject)=>{
    const req=https.get(url,{agent:false,signal,lookup:(_host,options,callback)=>{
      if(options.all)callback(null,[{address:ip,family:4}]);
      else callback(null,ip,4);
    },headers:{'user-agent':'IdeHub site-status','accept-encoding':'identity'}},response=>{
      const status=response.statusCode;
      const headers=response.headers;
      if(!body||(status>=300&&status<400&&headers.location)){
        resolve({status,headers,text:''});response.destroy();return;
      }
      const chunks=[];
      let bytes=0;
      response.on('data',chunk=>{
        bytes+=chunk.length;
        if(bytes>LIMIT){response.destroy(Error('Svaret overstiger 8 MB.'));return;}
        chunks.push(chunk);
      });
      response.once('error',reject);
      response.once('end',()=>resolve({status,headers,text:Buffer.concat(chunks).toString('utf8')}));
    });
    req.once('error',reject);
  });
  if(result.status>=300&&result.status<400&&result.headers.location){
    if(depth>=4)throw Error('For mange viderestillinger.');
    return request(new URL(result.headers.location,url).href,{body,depth:depth+1,signal});
  }
  return result;
}
export function sourceDate(value){
  let time;
  if(typeof value==='number'||typeof value==='string'&&/^-?\d+(?:\.\d+)?$/.test(value.trim())){
    const unix=Number(value);
    time=Math.abs(unix)<100000000000?unix*1000:unix;
  }else if(typeof value==='string'&&value.trim())time=Date.parse(value);
  return Number.isFinite(time)&&Math.abs(time)<=8.64e15?new Date(time).toISOString():null;
}
function readPath(root,path){
  return path.split('.').reduce((value,key)=>value!==null&&typeof value==='object'&&Object.hasOwn(value,key)?value[key]:undefined,root);
}
function safeError(error){
  if(error.code==='ENOTFOUND'||error.code==='EAI_AGAIN')return 'Domænet blev ikke fundet.';
  if(error.name==='AbortError'||error.name==='TimeoutError')return 'Siden svarede ikke inden 10 sekunder.';
  return String(error.message||'Ukendt fejl').slice(0,200);
}
export async function inspect(project, get=request){
  const row={project_id:project.id,checked_at:new Date().toISOString(),ok:false,http_status:null,response_ms:null,freshness_at:null,error:null};
  const started=performance.now();
  try{
    const response=await get(project.status_url);
    row.http_status=response.status;
    row.ok=response.status>=200&&response.status<400;
    if(!row.ok)row.error='HTTP '+response.status;
  }catch(error){row.error=safeError(error);}
  row.response_ms=Math.round(performance.now()-started);
  if(project.freshness_url&&row.ok){
    try{
      const path=project.freshness_json_path;
      const res=await get(project.freshness_url,{body:!!path});
      if(res.status<200||res.status>=400)throw Error('HTTP '+res.status);
      const value=path?readPath(JSON.parse(res.text),path):res.headers['last-modified'];
      row.freshness_at=sourceDate(value);
      if(!row.freshness_at)throw Error('Datoen kunne ikke læses.');
    }catch(error){row.error='Dataopdatering: '+safeError(error);}
  }
  return row;
}
async function main(){
  const url=new URL(process.env.SUPABASE_URL||'');
  const key=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(url.protocol!=='https:'||!/^([a-z]{20})\.supabase\.co$/.test(url.hostname)||url.pathname!=='/'||url.username||url.password||!key)throw Error('Udfyld gyldig Supabase-URL og Actions-secret.');
  async function rest(table,params,options={}){
    const address=new URL('/rest/v1/'+table,url);
    address.search=new URLSearchParams(params);
    const response=await fetch(address,{...options,signal:AbortSignal.timeout(15000),headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'}});
    if(!response.ok)throw Error('Supabase '+table+' svarede HTTP '+response.status);
    return response;
  }
  let checked=0;
  let previous=null;
  for(;;){
    const filters={select:'id,status_url,freshness_url,freshness_json_path',status_url:'not.is.null',order:'id.asc',limit:'100'};
    if(previous)filters.id='gt.'+previous;
    const projects=await (await rest('hub_projects',filters)).json();
    if(!projects.length)break;
    for(let start=0;start<projects.length;start+=5){
      const rows=await Promise.all(projects.slice(start,start+5).map(project=>inspect(project)));
      await rest('hub_site_checks',{}, {method:'POST',body:JSON.stringify(rows)});
      checked+=rows.length;
    }
    previous=projects.at(-1).id;
  }
  const expiry=new Date(Date.now()-90*86400000).toISOString();
  await rest('hub_site_checks',{checked_at:'lt.'+expiry},{method:'DELETE'});
  console.log('Registered '+checked+' site checks.');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  main().catch(error=>{console.error(error.message);process.exitCode=1;});
}
