import { copenhagenParts } from './date-da.js';

const pad=n=>String(n).padStart(2,'0');
const utc=date=>date.toISOString().replace(/[-:]|\.\d{3}/g,'');
const dateKey=({year,month,day})=>String(year)+pad(month)+pad(day);
const escaped=value=>String(value).replaceAll('\\','\\\\').replace(/\r?\n/g,'\\n').replaceAll(';','\\;').replaceAll(',','\\,');
function fold(line){
  const enc=new TextEncoder();
  const rows=[];
  let row='',length=0;
  for(const char of line){
    const bytes=enc.encode(char).length;
    if(length+bytes>75){rows.push(row);row=' ';length=1;}
    row+=char;length+=bytes;
  }
  rows.push(row);
  return rows.join('\r\n');
}
export function eventIcs(event,title,description='',now=new Date(),uid=crypto.randomUUID()){
  const start=event.start;
  const parts=copenhagenParts(start);
  const tomorrow=new Date(Date.UTC(parts.year,parts.month-1,parts.day+1));
  const allDayEnd={year:tomorrow.getUTCFullYear(),month:tomorrow.getUTCMonth()+1,day:tomorrow.getUTCDate()};
  const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//IdeHub//Kalender//DA','BEGIN:VEVENT','UID:'+uid+'@idehub','DTSTAMP:'+utc(now),
    'SUMMARY:'+escaped(title),'DESCRIPTION:'+escaped(description)];
  if(event.allDay)lines.push('DTSTART;VALUE=DATE:'+dateKey(parts),'DTEND;VALUE=DATE:'+dateKey(allDayEnd));
  else lines.push('DTSTART:'+utc(start),'DTEND:'+utc(new Date(start.getTime()+3600000)),'BEGIN:VALARM','TRIGGER:-PT30M','ACTION:DISPLAY','DESCRIPTION:Påmindelse fra IdéHub','END:VALARM');
  lines.push('END:VEVENT','END:VCALENDAR');
  return lines.map(fold).join('\r\n')+'\r\n';
}
export function downloadEvent(event,title,description){
  const file=new Blob([eventIcs(event,title,description)],{type:'text/calendar;charset=utf-8'});
  const url=URL.createObjectURL(file);
  const download=document.createElement('a');
  download.href=url;
  download.download='idehub-kalender.ics';
  download.click();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
}
