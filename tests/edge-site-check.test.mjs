import assert from 'node:assert/strict';
import test from 'node:test';
import { edgeRequest, unsupportedAddress } from '../supabase/functions/site-status/edge-request.mjs';

test('Edge checker sends no request to a URL outside the monitored origins, including redirects', async () => {
  const requests = [];
  const redirect = async (url, options) => {
    requests.push(url.href);
    assert.equal(options.redirect, 'manual');
    return new Response(null, { status: 302, headers: { location: 'https://example.com/status' } });
  };
  await assert.rejects(edgeRequest('https://example.com/status', {}, redirect), { message: unsupportedAddress });
  await assert.rejects(edgeRequest('https://beersniffer.dk/', {}, redirect), { message: unsupportedAddress });
  assert.deepEqual(requests, ['https://beersniffer.dk/']);
});

test('Edge checker reads freshness JSON and exposes the response date header', async () => {
  const when = 'Tue, 22 Dec 2026 08:00:00 GMT';
  const data = '{"updated_at":"2026-12-22T08:00:00Z"}';
  const get = async () => new Response(data, { headers: { 'Last-Modified': when } });
  const result = await edgeRequest('https://beersniffer.dk/data.json', { body: true }, get);
  assert.deepEqual(result, { status: 200, headers: { 'last-modified': when }, text: data });
});
