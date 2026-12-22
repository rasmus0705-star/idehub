import assert from 'node:assert/strict';
import test from 'node:test';
import { statusOf } from '../js/lib/site-state.js';

const now = Date.parse('2026-12-22T13:00:00Z');
const check = {checked_at:'2026-12-22T12:17:00Z',ok:true,freshness_at:null};
test('distinguishes fresh responses, failures and sites not yet checked', () => {
  assert.equal(statusOf({},check,{now}),'up');
  assert.equal(statusOf({},{...check,ok:false},{now}),'down');
  assert.equal(statusOf({},null,{now}),'unknown');
});
test('warns when the monitor has no recent measurement', () => {
  assert.equal(statusOf({},{...check,checked_at:'2026-12-22T09:00:00Z'},{now}),'delayed');
  assert.equal(statusOf({},{...check,checked_at:'2026-12-22T09:00:00Z'},{now,historical:true}),'up');
});
test('reports old or missing data separately from a site outage', () => {
  const project={freshness_url:'https://example.com/data.json',freshness_max_hours:48};
  assert.equal(statusOf(project,check,{now}),'stale');
  assert.equal(statusOf(project,{...check,freshness_at:'2026-12-20T08:00:00Z'},{now}),'stale');
  assert.equal(statusOf(project,{...check,freshness_at:'2026-12-22T06:00:00Z'},{now}),'up');
});
