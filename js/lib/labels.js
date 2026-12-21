export const kinds = { website:'Hjemmeside', app:'App', event:'Arrangement', other:'Andet' };
export const projectStatuses = { live:'Live', active:'Aktiv', idea:'Idé', paused:'På pause', archived:'Arkiveret' };
export const linkTypes = { live:'Live-side', admin:'Admin', repo:'Repo', database:'Database', analytics:'Statistik', seo:'SEO', docs:'Dokumentation', other:'Andet' };
export const ideaStatuses = { new:'Ny', considering:'Overvejes', active:'Aktiv', done:'Færdig', dropped:'Droppet' };
export const openIdea = idea => ['new','considering','active'].includes(idea.status);
export const bySort = (a,b) => a.sort_order - b.sort_order || (a.name || a.title).localeCompare(b.name || b.title, 'da');
export const allowedUrl = value => {
  try {
    const url = new URL(value);
    return /^https?:$/.test(url.protocol) && !url.username && !url.password ? url : null;
  } catch { return null; }
};
export const slugify = name => name.toLowerCase().replaceAll('æ','ae').replaceAll('ø','oe').replaceAll('å','aa')
  .normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
