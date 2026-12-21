import { allowedUrl } from './labels.js';

export function sharedDraft(params) {
  const title = params.get('title')?.trim() || '';
  const text = params.get('text')?.trim() || '';
  const address = params.get('url')?.trim() || '';
  const embedded = text.match(/https?:\/\/[^\s<>"\u00ab\u00bb]+/i)?.[0];
  const url = allowedUrl(address) || allowedUrl(embedded?.replace(/[.,;!?)\]]+$/, ''));
  if (!url) {
    const content = [...new Set([title, text, address].filter(Boolean))].join('\n');
    return content ? { kind: 'note', text: content } : null;
  }

  return {
    kind: 'link',
    url: url.href,
    title: title && !allowedUrl(title) ? title.slice(0, 200) : url.hostname,
    note: (embedded ? text.replace(embedded, '') : text).trim(),
  };
}
