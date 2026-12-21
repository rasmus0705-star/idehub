import { supabase } from './supabase.js';
const tables = ['projects','links','ideas'];
export const store = {
  userId: '',
  projects: [], links: [], ideas: [],
  async open(userId) {
    if (this.userId === userId) return;
    this.close();
    this.userId = userId;
    await this.refresh();
  },
  close() {
    this.userId = '';
    for (const table of tables) this[table] = [];
  },
  async refresh() {
    const uid = this.userId;
    const entries = await Promise.all(tables.map(async name => {
      const rows = [];
      for (let start=0;;start+=500) {
        const { data,error } = await supabase.from('hub_' + name).select('*').eq('user_id',uid).order('id').range(start,start+499);
        if (error) throw error;
        rows.push(...data);
        if (data.length < 500) return [name,rows];
      }
    }));
    if (uid === this.userId) Object.assign(this,Object.fromEntries(entries));
  },
  async mutate(table, op, fields) {
    if (!tables.includes(table) || !this.userId) throw new Error('Ugyldig ændring.');
    const remote = supabase.from('hub_' + table);
    let response;
    if (op === 'create') response = await remote.insert(fields);
    else if (op === 'delete') response = await remote.delete().eq('id', fields.id);
    else {
      const { id, ...patch } = fields;
      response = await remote.update(patch).eq('id', id);
    }
    if (response.error) throw response.error;
    await this.refresh();
  },
};
