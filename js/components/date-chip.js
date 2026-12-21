import { el, button } from '../dom.js';
import { copenhagenDate,copenhagenParts,parseDanishDate,TIME_ZONE } from '../lib/date-da.js';
import { downloadEvent } from '../lib/ics.js';

const dayFormat=new Intl.DateTimeFormat('da-DK',{timeZone:TIME_ZONE,weekday:'short',day:'numeric',month:'numeric'});
const timeFormat=new Intl.DateTimeFormat('da-DK',{timeZone:TIME_ZONE,hour:'2-digit',minute:'2-digit'});
const pad=n=>String(n).padStart(2,'0');
export function reminderDate(event){
  const {year,month,day}=copenhagenParts(event.start);
  return event.allDay?copenhagenDate(year,month,day,9):event.start;
}
export function displayDate(iso){
  const value=new Date(iso);
  return dayFormat.format(value)+' kl. '+timeFormat.format(value);
}
export function localDateTime(value){
  if(!value)return '';
  const d=copenhagenParts(new Date(value));
  return d.year+'-'+pad(d.month)+'-'+pad(d.day)+'T'+pad(d.hour)+':'+pad(d.minute);
}
export function fromDateTime(value){
  const parts=value?.split(/[-T:]/).map(Number);
  return parts?.length===5?copenhagenDate(...parts):null;
}
export function later(days,hour=9){
  const parts=copenhagenParts(new Date());
  const future=new Date(Date.UTC(parts.year,parts.month-1,parts.day+days));
  return copenhagenDate(future.getUTCFullYear(),future.getUTCMonth()+1,future.getUTCDate(),hour);
}
export function dateChip(text,{id,title,onRemind}){
  const key=id?'idehub-date-dismissed-'+id:null;
  const event=parseDanishDate(text);
  if(!event||(key&&localStorage.getItem(key)===event.match))return null;
  const chip=el('div',{class:'row item'},el('span',{},'📅 '+(event.allDay?dayFormat.format(event.start):displayDate(event.start))),
    button('Tilføj til kalender',()=>downloadEvent(event,title,text)),
    button('Påmind mig',()=>onRemind(reminderDate(event))),
    button('✕',()=>{if(key)localStorage.setItem(key,event.match);chip.remove();},{'aria-label':'Skjul dato'}));
  return chip;
}
