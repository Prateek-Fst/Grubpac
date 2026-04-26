import { createClient } from '@supabase/supabase-js';
import { config } from './config.js';

if (!config.supabase.url || !config.supabase.anonKey) {
  console.error('[db] SUPABASE_URL or SUPABASE_ANON_KEY missing in .env');
  process.exit(1);
}

// Use the service-role key on the server when provided (bypasses RLS),
// otherwise fall back to the anon key. RLS is disabled in our schema either way,
// because the Express layer is the trust boundary.
const key = config.supabase.serviceRoleKey || config.supabase.anonKey;

export const supabase = createClient(config.supabase.url, key, {
  auth: { persistSession: false },
});

export async function pingDB() {
  const { error } = await supabase.from('users').select('id').limit(1);
  if (error) {
    console.error('[db] Supabase ping failed:', error.message);
    console.error('[db] Did you run db/schema.sql in the Supabase SQL editor?');
    process.exit(1);
  }
  console.log('[db] connected to Supabase:', config.supabase.url);
}

// snake_case → camelCase mapper for outgoing JSON.
export function toCamel(row) {
  if (!row) return row;
  if (Array.isArray(row)) return row.map(toCamel);
  const out = {};
  for (const [k, v] of Object.entries(row)) {
    const camel = k.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
    out[camel] = v;
  }
  return out;
}

// camelCase → snake_case mapper for incoming JSON we want to write to Postgres.
export function toSnake(obj) {
  if (!obj) return obj;
  if (Array.isArray(obj)) return obj.map(toSnake);
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    const snake = k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
    out[snake] = v;
  }
  return out;
}
