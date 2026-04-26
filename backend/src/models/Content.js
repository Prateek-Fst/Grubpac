// Content model – describes the `content` table and provides DAO helpers.
//
// Row shape:
//
// /**
//  * @typedef {Object} ContentRow
//  * @property {string} id
//  * @property {string} title
//  * @property {string|null} description
//  * @property {string} subject              normalised lowercase
//  * @property {string} file_path
//  * @property {string|null} file_url
//  * @property {string} file_type            MIME type
//  * @property {number} file_size            bytes
//  * @property {string} uploaded_by          users.id
//  * @property {'uploaded'|'pending'|'approved'|'rejected'} status
//  * @property {string|null} rejection_reason
//  * @property {string|null} approved_by     users.id
//  * @property {string|null} approved_at     ISO timestamp
//  * @property {string|null} start_time      ISO timestamp
//  * @property {string|null} end_time        ISO timestamp
//  * @property {number|null} rotation_minutes
//  * @property {number} view_count
//  * @property {string} created_at           ISO timestamp
//  */

import { supabase } from '../utils/db.js';
import { TABLES, STATUSES } from './schema.js';

export const TABLE = TABLES.CONTENT;

export const COLUMNS = Object.freeze([
  'id', 'title', 'description', 'subject',
  'file_path', 'file_url', 'file_type', 'file_size',
  'uploaded_by', 'status', 'rejection_reason',
  'approved_by', 'approved_at',
  'start_time', 'end_time', 'rotation_minutes',
  'view_count', 'created_at',
]);

const WITH_UPLOADER = '*, uploader:uploaded_by(id, name, email, role)';

export async function insert(row) {
  const { data, error } = await supabase.from(TABLE).insert(row).select('*').single();
  if (error) throw new Error(error.message);
  return data;
}

export async function findById(id, { join = false } = {}) {
  const { data, error } = await supabase
    .from(TABLE)
    .select(join ? WITH_UPLOADER : '*')
    .eq('id', id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

export async function update(id, patch) {
  const { data, error } = await supabase
    .from(TABLE)
    .update(patch)
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data;
}

export async function remove(id) {
  const { error } = await supabase.from(TABLE).delete().eq('id', id);
  if (error) throw new Error(error.message);
}

// Paginated, filterable list. Returns `{ items, count }`.
export async function list({ status, subject, teacherId, page = 1, pageSize = 20, ownerOnly = null } = {}) {
  let q = supabase.from(TABLE).select(WITH_UPLOADER, { count: 'exact' });
  if (ownerOnly)            q = q.eq('uploaded_by', ownerOnly);
  else if (teacherId)       q = q.eq('uploaded_by', teacherId);
  if (status)               q = q.eq('status', status);
  if (subject)              q = q.eq('subject', subject);

  const from = (page - 1) * pageSize;
  const to   = from + pageSize - 1;
  q = q.order('created_at', { ascending: false }).range(from, to);

  const { data, count, error } = await q;
  if (error) throw new Error(error.message);
  return { items: data || [], count: count || 0 };
}

// Pull every approved row for one teacher (used by the rotation engine).
export async function approvedForTeacher(teacherId) {
  const { data, error } = await supabase
    .from(TABLE)
    .select(`
      id, title, description, subject, file_url, file_path, file_type, file_size,
      uploaded_by, status, start_time, end_time, rotation_minutes, approved_at,
      created_at,
      schedule:content_schedule(slot_id, rotation_order, duration)
    `)
    .eq('uploaded_by', teacherId)
    .eq('status', STATUSES.APPROVED);
  if (error) throw new Error(error.message);
  return data || [];
}

export async function bumpViewCount(id) {
  const { data: row } = await supabase
    .from(TABLE)
    .select('view_count')
    .eq('id', id)
    .maybeSingle();
  if (!row) return;
  await supabase
    .from(TABLE)
    .update({ view_count: (row.view_count || 0) + 1 })
    .eq('id', id);
}
