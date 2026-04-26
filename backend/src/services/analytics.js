// Subject-wise + teacher-wise analytics, computed on demand.

import { supabase, toCamel } from '../utils/db.js';
import { ViewModel, UserModel, TABLES } from '../models/index.js';

export async function subjectAnalytics({ since } = {}) {
  const rows = await ViewModel.listSince(since || null);
  const counts = new Map();
  for (const row of rows) {
    counts.set(row.subject, (counts.get(row.subject) || 0) + 1);
  }
  return [...counts.entries()]
    .map(([subject, views]) => ({ subject, views }))
    .sort((a, b) => b.views - a.views);
}

export async function contentUsage({ teacherId, subject, limit = 20 } = {}) {
  let q = supabase
    .from(TABLES.CONTENT)
    .select('id, title, subject, uploaded_by, view_count, status, created_at')
    .order('view_count', { ascending: false })
    .limit(Math.min(100, Number(limit) || 20));
  if (teacherId) q = q.eq('uploaded_by', teacherId);
  if (subject) q = q.eq('subject', String(subject).toLowerCase());
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return toCamel(data || []);
}

export async function teacherActivity() {
  const { data, error } = await supabase
    .from(TABLES.CONTENT)
    .select('uploaded_by, status');
  if (error) throw new Error(error.message);

  const byTeacher = new Map();
  for (const row of data || []) {
    const t = byTeacher.get(row.uploaded_by) || { total: 0, approved: 0, pending: 0, rejected: 0 };
    t.total += 1;
    t[row.status === 'approved' ? 'approved' : row.status === 'rejected' ? 'rejected' : 'pending'] += 1;
    byTeacher.set(row.uploaded_by, t);
  }

  const ids = [...byTeacher.keys()];
  if (!ids.length) return [];

  const teachers = await Promise.all(ids.map((id) => UserModel.findById(id)));
  return teachers
    .filter(Boolean)
    .map((u) => ({
      teacherId: u.id,
      name: u.name,
      email: u.email,
      ...byTeacher.get(u.id),
    }))
    .sort((a, b) => b.total - a.total);
}
