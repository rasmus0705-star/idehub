const origins = new Set([
  'https://beersniffer.dk',
  'https://www.beersniffer.dk',
  'https://romsniffer.dk',
  'https://www.romsniffer.dk',
  'https://rasmus0705-star.github.io',
]);
const maxBytes = 8 * 1024 * 1024;
export const unsupportedAddress = 'Adressen kan kun tjekkes automatisk.';

export function canCheckNow(address) {
  try {
    const url = new URL(address);
    return origins.has(url.origin) && !url.username && !url.password;
  } catch {
    return false;
  }
}

export async function edgeRequest(address, { body = false, signal = AbortSignal.timeout(10000) } = {}, get = fetch) {
  let url = new URL(address);
  for (let redirects = 0; redirects <= 4; redirects++) {
    // Validate every hop before issuing a request from the Edge runtime.
    if (!canCheckNow(url)) throw new Error(unsupportedAddress);
    const response = await get(url, { signal, redirect: 'manual' });
    const status = response.status;
    const location = response.headers.get('location');
    if (status >= 300 && status < 400 && location) {
      await response.body?.cancel();
      url = new URL(location, url);
      continue;
    }

    const headers = { 'last-modified': response.headers.get('last-modified') };
    if (!body || !response.body) {
      await response.body?.cancel();
      return { status, headers, text: '' };
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let text = '';
    let bytes = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) return { status, headers, text: text + decoder.decode() };
        bytes += value.byteLength;
        if (bytes > maxBytes) {
          await reader.cancel();
          throw new Error('Svaret overstiger 8 MB.');
        }
        text += decoder.decode(value, { stream: true });
      }
    } finally {
      reader.releaseLock();
    }
  }
  throw new Error('For mange viderestillinger.');
}
