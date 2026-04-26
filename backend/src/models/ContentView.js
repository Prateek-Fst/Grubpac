// ContentView model – analytics ledger. Every public hit logs one row.
//
// /**
//  * @typedef {Object} ContentViewRow
//  * @property {string} id
//  * @property {string|null} content_id
//  * @property {string|null} teacher_id
//  * @property {string|null} subject
//  * @property {string} viewed_at      ISO timestamp
//  * @property {string|null} ip
//  * @property {string|null} user_agent
//  */

import { supabase } from '../utils/db.js';
import { TABLES } from './schema.js';

export const TABLE = TABLES.CONTENT_VIEWS;
export const COLUMNS = Object.freeze([
  'id', 'content_id', 'teacher_id', 'subject', 'viewed_at', 'ip', 'user_agent',
]);

export async function insert({ contentId, teacherId, subject, ip, userAgent }) {
  const { error } = await supabase.from(TABLE).insert({
    content_id: contentId,
    teacher_id: teacherId,
    subject,
    ip,
    user_agent: userAgent,
  });
  if (error) throw new Error(error.message);
}

export async function listSince(sinceIso = null) {
  let q = supabase.from(TABLE).select('subject, viewed_at, content_id, teacher_id');
  if (sinceIso) q = q.gte('viewed_at', sinceIso);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return data || [];
}
