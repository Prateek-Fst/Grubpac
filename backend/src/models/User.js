// User model – describes the `users` table and provides DAO helpers.
//
// Row shape (matches db/schema.sql):
//
// /**
//  * @typedef {Object} UserRow
//  * @property {string} id            uuid (pk)
//  * @property {string} name
//  * @property {string} email         unique
//  * @property {string} password_hash bcrypt hash (NEVER serialised to clients)
//  * @property {'principal'|'teacher'} role
//  * @property {string} created_at    ISO timestamp
//  */

import { supabase } from '../utils/db.js';
import { TABLES } from './schema.js';

export const TABLE = TABLES.USERS;

export const COLUMNS = Object.freeze([
  'id', 'name', 'email', 'password_hash', 'role', 'created_at',
]);

const PUBLIC_COLUMNS = 'id, name, email, role, created_at';

export async function findByEmail(email) {
  const { data, error } = await supabase
    .from(TABLE)
    .select('*')
    .eq('email', email)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

export async function findById(id, { withHash = false } = {}) {
  const { data, error } = await supabase
    .from(TABLE)
    .select(withHash ? '*' : PUBLIC_COLUMNS)
    .eq('id', id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

export async function create({ name, email, password_hash, role }) {
  const { data, error } = await supabase
    .from(TABLE)
    .insert({ name, email, password_hash, role })
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data;
}

export async function listByRole(role) {
  const { data, error } = await supabase
    .from(TABLE)
    .select(PUBLIC_COLUMNS)
    .eq('role', role)
    .order('created_at', { ascending: true });
  if (error) throw new Error(error.message);
  return data || [];
}
