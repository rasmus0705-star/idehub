import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sharedDraft } from '../js/lib/share.js';

const share = values => sharedDraft(new URLSearchParams(values));

test('preserves a shared URL, title and note', () => {
  assert.deepEqual(share({url:'https://example.com/page#details',title:'Læs senere',text:'Gem dette'}),
    {kind:'link',url:'https://example.com/page#details',title:'Læs senere',note:'Gem dette'});
});
test('extracts a URL from Android shared text', () => {
  assert.deepEqual(share({text:'Se https://example.com/siden.'}),
    {kind:'link',url:'https://example.com/siden',title:'example.com',note:'Se'});
});
test('defaults to the hostname if the title is the URL', () => {
  assert.equal(share({url:'https://example.com/',title:'https://example.com/'}).title,'example.com');
});
test('opens a note for plain text and title-only shares', () => {
  assert.deepEqual(share({title:'Notat',text:'Husk mødet'}),{kind:'note',text:'Notat\nHusk mødet'});
  assert.deepEqual(share({title:'Husk mødet'}),{kind:'note',text:'Husk mødet'});
});
test('rejects unsupported schemes and authenticated URLs as links', () => {
  assert.equal(share({url:'javascript:alert(1)'}).kind,'note');
  assert.equal(share({url:'https://name:password@example.com/'}).kind,'note');
  assert.equal(share({}),null);
});
