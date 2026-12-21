export const TIME_ZONE='Europe/Copenhagen';
const formatter=new Intl.DateTimeFormat('en-GB',{timeZone:TIME_ZONE,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const months='januar februar marts april maj juni juli august september oktober november december'.split(' ');
const abbreviations='jan feb mar apr maj jun jul aug sep okt nov dec'.split(' ');
const weekdays='søndag mandag tirsdag onsdag torsdag fredag lørdag'.split(' ');
const amounts={en:1,et:1,to:2,tre:3,fire:4,fem:5};
const boundary='(?<![\\p{L}\\p{N}])';
const end='(?![\\p{L}\\p{N}])';
const prefix='(?:(?:den|d\\.)\\s+)?';
const monthNames=[...months,...abbreviations,'sept'].sort((a,b)=>b.length-a.length).join('|');

export function copenhagenParts(date){
  const values=formatter.formatToParts(date);
  return Object.fromEntries(values.filter(part=>part.type!=='literal').map(part=>[part.type,Number(part.value)]));
}
const serial=({year,month,day,hour=0,minute=0})=>Date.UTC(year,month-1,day,hour,minute);
export function copenhagenDate(year,month,day,hour=0,minute=0){
  if(year<1000||year>9999||month<1||month>12||day<1||hour<0||hour>23||minute<0||minute>59)return null;
  const target=serial({year,month,day,hour,minute});
  const utc=new Date(target);
  if(utc.getUTCDate()!==day)return null;
  let probe=target;
  for(let i=0;i<5;i++){
    const wall=serial(copenhagenParts(new Date(probe)));
    if(wall===target)return new Date(probe);
    probe+=target-wall;
  }
  return null;
}
function shift(day,number){
  const value=new Date(serial(day)+number*86400000);
  return {year:value.getUTCFullYear(),month:value.getUTCMonth()+1,day:value.getUTCDate()};
}
function addMonth(day,count){
  const end=new Date(Date.UTC(day.year,day.month+count,0)).getUTCDate();
  const next=new Date(Date.UTC(day.year,day.month-1+count,Math.min(day.day,end)));
  return {year:next.getUTCFullYear(),month:next.getUTCMonth()+1,day:next.getUTCDate()};
}
const pattern=(source)=>new RegExp(boundary+source+end,'giu');
const expressions=[
  ['relative',pattern('i (?:overmorgen|morgen|aften|dag)')],
  ['weekend',pattern('i weekenden')],
  ['weekday',pattern('(?:(?:på\\s+)?næste\\s+|på\\s+)?('+weekdays.join('|')+')')],
  ['offset',pattern('om (\\d{1,3}|en|et|to|tre|fire|fem)\\s+(dag(?:e)?|uge(?:r)?|måned(?:er)?)')],
  ['iso',pattern('(\\d{4})-(\\d{2})-(\\d{2})')],
  ['numeric',pattern(prefix+'(\\d{1,2})([./-])(\\d{1,2})(?:[./ -](\\d{4}))?(?![./-]\\d)')],
  ['named',pattern(prefix+'(\\d{1,2})\\.?\\s+('+monthNames+')(?:\\.?\\s+(\\d{4}))?')],
];
function timeAfter(text,start){
  const match=text.slice(start).match(/^\s+(?:(?:klokken|kl\.?)\s*(\d{1,2})(?:[.:](\d{2}))?|(\d{1,2})[.:](\d{2}))(?![\d.:])/i);
  if(!match)return null;
  return {hour:Number(match[1]||match[3]),minute:Number(match[2]||match[4]||0),length:match[0].length};
}

export function parseDanishDate(text,now=new Date()){
  if(!text||Number.isNaN(now.getTime()))return null;
  const current=copenhagenParts(now);
  const today={year:current.year,month:current.month,day:current.day};
  const candidates=expressions.flatMap(([kind,re])=>[...text.matchAll(re)].map(match=>({kind,match}))).sort((a,b)=>a.match.index-b.match.index);
  for(const {kind,match} of candidates){
    const value=match[0].toLowerCase();
    const stop=match.index+match[0].length;
    const time=timeAfter(text,stop);
    if(time&&(time.hour>23||time.minute>59))continue;
    let date=today;
    let defaultTime=null;
    if(kind==='relative'){
      date=shift(today,value==='i overmorgen'?2:value==='i morgen'?1:0);
      if(value==='i aften')defaultTime={hour:19,minute:0};
    }else if(kind==='weekday'||kind==='weekend'){
      const weekday=kind==='weekend'?6:weekdays.indexOf(match[1].toLowerCase());
      const delta=(weekday-new Date(serial(today)).getUTCDay()+7)%7;
      const sameDay=time&&copenhagenDate(today.year,today.month,today.day,time.hour,time.minute)>now;
      date=shift(today,delta||(sameDay&&kind==='weekday'?0:7));
    }else if(kind==='offset'){
      const amount=amounts[match[1].toLowerCase()]??Number(match[1]);
      date=match[2].startsWith('måned')?addMonth(today,amount):shift(today,amount*(match[2].startsWith('uge')?7:1));
    }else{
      let day,month,year;
      if(kind==='iso'){year=Number(match[1]);month=Number(match[2]);day=Number(match[3]);}
      if(kind==='numeric'){
        day=Number(match[1]);month=Number(match[3]);year=Number(match[4]);
        const before=text.slice(0,match.index);
        const after=text.slice(stop);
        if((!year&&match[2]==='-' )||/(?:version|ver\.?|v)\s*$/i.test(before)||/^\s*(?:kr\.?|%|cm|kg)(?!\p{L})/iu.test(after))continue;
      }
      if(kind==='named'){
        day=Number(match[1]);year=Number(match[3]);
        const part=match[2].toLowerCase().slice(0,3);
        month=abbreviations.indexOf(part)+1;
      }
      date={day,month,year:year||today.year};
      if(!year&&(month<today.month||month===today.month&&day<today.day))date.year++;
    }
    const clock=time||defaultTime;
    const start=copenhagenDate(date.year,date.month,date.day,clock?.hour,clock?.minute);
    if(start)return {start,allDay:!clock,match:text.slice(match.index,stop+(time?.length||0))};
  }
  return null;
}
