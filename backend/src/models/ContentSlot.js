// ContentSlot model – one row per subject. The slot exists purely so the
// schedule rows have something to bind against.
//
// /**
//  * @typedef {Object} ContentSlotRow
//  * @property {string} id          uuid
//  * @property {string} subject     unique, lowercased
//  * @property {string} created_at  ISO timestamp
//  */

import { supabase } from '../utils/db.js';
import { TABLES } from './schema.js';

export const TABLE = TABLES.CONTENT_SLOTS;
export const COLUMNS = Object.freeze(['id', 'subject', 'created_at']);

export async function findBySubject(subject) {
  const { data, error } = await supabase
    .from(TABLE)
    .select('*')
    .eq('subject', subject)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

export async function insert(subject) {
  const { data, error } = await supabase
    .from(TABLE)
    .insert({ subject })
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data;
}

export async function listAll() {
  const { data, error } = await supabase
    .from(TABLE)
    .select('*')
    .order('subject', { ascending: true });
  if (error) throw new Error(error.message);
  return data || [];
}
