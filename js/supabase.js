import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../config.js';

export const supabase = globalThis.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { storageKey: 'idehub-auth', persistSession: true, flowType: 'pkce' },
});
