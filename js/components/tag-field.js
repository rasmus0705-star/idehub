import { button, el, field } from '../dom.js';

export function tagField(initial, known, onChange) {
  let tags = [...initial];
  const entry = el('input', { list: 'idea-tags', maxLength: 80, placeholder: 'Fx indkøb eller hjemmeside' });
  const chips = el('div', { class: 'row', 'aria-label': 'Valgte tags' });
  const suggestions = el('datalist', { id: 'idea-tags' });

  function render() {
    chips.replaceChildren(...tags.map(tag => button(tag + ' ×', () => {
      tags = tags.filter(value => value !== tag);
      render();
      entry.focus();
      onChange();
    }, { class: 'tag-chip', 'aria-label': 'Fjern tag ' + tag })));
    suggestions.replaceChildren(...known.filter(tag => !tags.includes(tag)).map(value => el('option', { value })));
  }

  function addTags() {
    const next = entry.value.split(',').map(value => value.trim()).filter(Boolean);
    entry.value = '';
    if (!next.length) return;
    tags = [...new Set([...tags, ...next])];
    render();
    onChange();
  }

  entry.addEventListener('keydown', event => {
    if (event.isComposing || !['Enter', ','].includes(event.key)) return;
    event.preventDefault();
    addTags();
  });
  entry.addEventListener('blur', addTags);
  render();

  const add = button('Tilføj tag', () => { addTags(); entry.focus(); });
  return { element: el('div', { class: 'stack tag-field' }, chips, el('div', { class: 'row' },
    field('Tilføj tag', entry), add), suggestions), value: () => [...tags] };
}
