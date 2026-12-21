import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseDanishDate,copenhagenDate,copenhagenParts} from '../js/lib/date-da.js';
import {eventIcs} from '../js/lib/ics.js';

const now=copenhagenDate(2026,12,22,10);
const cases=[
 ['i dag',2026,12,22],['i morgen',2026,12,23],['i overmorgen',2026,12,24],['i aften',2026,12,22,19,0],
 ['på mandag',2026,12,28],['tirsdag',2026,12,29],['tirsdag kl. 12',2026,12,22,12,0],['tirsdag kl 8',2026,12,29,8,0],
 ['næste onsdag',2026,12,23],['på næste torsdag',2026,12,24],['fredag',2026,12,25],['lørdag',2026,12,26],['søndag',2026,12,27],['i weekenden',2026,12,26],
 ['om 1 dag',2026,12,23],['om to dage',2026,12,24],['om tre dage',2026,12,25],['om fire dage',2026,12,26],['om fem dage',2026,12,27],
 ['om en uge',2026,12,29],['om et uge',2026,12,29],['om 2 uger',2027,1,5],['om en måned',2027,1,22],
 ['12/9',2027,9,12],['d. 12/9',2027,9,12],['den 12/9',2027,9,12],['12.9',2027,9,12],
 ['12/9-2026',2026,9,12],['12/9 2026',2026,9,12],['12.09.2026',2026,9,12],['12-09-2026',2026,9,12],['2026-09-12',2026,9,12],
 ['12. september',2027,9,12],['12 sep',2027,9,12],['den 12. sept. 2026',2026,9,12],['5/1',2027,1,5],
 ['i morgen klokken 18',2026,12,23,18,0],['i morgen kl. 18.30',2026,12,23,18,30],['i morgen kl. 18:30',2026,12,23,18,30],
 ['i morgen 18:30',2026,12,23,18,30],['i morgen 18.30',2026,12,23,18,30],['i aften kl. 21',2026,12,22,21,0],['12/9 kl. 9',2027,9,12,9,0],
 ['3 flasker',null],['version 2.5',null],['18 kr.',null],['18:30',null],['31/2',null],['12/9 klokken 26',null],
];
for(const [text,year,month,day,hour=0,minute=0] of cases)test(text,()=>{
  const parsed=parseDanishDate(text,now);
  if(year===null){assert.equal(parsed,null);return;}
  assert.deepEqual(copenhagenParts(parsed.start),{day,month,year,hour,minute});
  assert.equal(parsed.allDay,cases.find(c=>c[0]===text).length===4);
});
test('samme lørdag før og efter tiden',()=>{
  assert.equal(copenhagenParts(parseDanishDate('på lørdag kl. 18',copenhagenDate(2026,12,26,17)).start).day,26);
  assert.equal(copenhagenParts(parseDanishDate('på lørdag kl. 18',copenhagenDate(2026,12,26,19)).start).day,2);
});
test('Copenhagen daylight saving boundary',()=>{
  assert.equal(copenhagenDate(2027,3,28,2,30),null);
  assert.equal(copenhagenDate(2027,3,28,3,30).toISOString(),'2027-03-28T01:30:00.000Z');
});
test('Calendar event dates and alarm',()=>{
  const all=eventIcs(parseDanishDate('i morgen',now),'Årsmøde','',now,'fixture');
  assert.match(all,/DTSTART;VALUE=DATE:20261223\r\nDTEND;VALUE=DATE:20261224/);
  const timed=eventIcs(parseDanishDate('i morgen kl. 18',now),'Møde','',now,'fixture');
  assert.match(timed,/DTSTART:20261223T170000Z/);
  assert.match(timed,/TRIGGER:-PT30M/);
});
