import { pathToFileURL } from 'node:url';
import { inspect } from '../supabase/functions/site-status/inspect.mjs';
export { inspect, sourceDate } from '../supabase/functions/site-status/inspect.mjs';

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
