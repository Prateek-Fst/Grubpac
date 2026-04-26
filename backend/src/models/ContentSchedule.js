// ContentSchedule model – binds a content row into a subject's rotation.
//
// /**
//  * @typedef {Object} ContentScheduleRow
//  * @property {string} id
//  * @property {string} content_id      content.id
//  * @property {string} slot_id         content_slots.id
//  * @property {number} rotation_order  ascending integer per slot
//  * @property {number} duration        minutes per loop slice
//  * @property {string} created_at
//  */

import { supabase } from '../utils/db.js';
import { TABLES } from './schema.js';

export const TABLE = TABLES.CONTENT_SCHEDULE;
export const COLUMNS = Object.freeze([
  'id', 'content_id', 'slot_id', 'rotation_order', 'duration', 'created_at',
]);

export async function findBinding(contentId, slotId) {
  const { data, error } = await supabase
    .from(TABLE)
    .select('id, rotation_order, duration')
    .eq('content_id', contentId)
    .eq('slot_id', slotId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

export async function maxRotationOrder(slotId) {
  const { data, error } = await supabase
    .from(TABLE)
    .select('rotation_order')
    .eq('slot_id', slotId)
    .order('rotation_order', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data?.rotation_order ?? -1;
}

export async function insert({ content_id, slot_id, rotation_order, duration }) {
  const { data, error } = await supabase
    .from(TABLE)
    .insert({ content_id, slot_id, rotation_order, duration })
    .select('id')
    .single();
  if (error) throw new Error(error.message);
  return data;
}

export async function updateDuration(id, duration) {
  const { error } = await supabase.from(TABLE).update({ duration }).eq('id', id);
  if (error) throw new Error(error.message);
}

export async function deleteForContent(contentId) {
  const { error } = await supabase.from(TABLE).delete().eq('content_id', contentId);
  if (error) throw new Error(error.message);
}

export async function listForSlot(slotId) {
  const { data, error } = await supabase
    .from(TABLE)
    .select('*, content:content_id(*)')
    .eq('slot_id', slotId)
    .order('rotation_order', { ascending: true });
  if (error) throw new Error(error.message);
  return data || [];
}
