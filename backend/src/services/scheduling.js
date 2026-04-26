// Scheduling / rotation engine.
//
// Rules implemented (per spec):
//   • Each subject has its own broadcast slot.
//   • Multiple content items per subject rotate based on per-item duration.
//   • The rotation loops continuously; "now" picks one active item.
//   • Approval is necessary but not sufficient: the teacher's [start_time,
//     end_time] window must also include now() for the item to be eligible.
//   • If a teacher has zero eligible items in a subject, that subject is
//     skipped (no fallback to other teachers – broadcast is per-teacher).
//
// The engine has no background timers – activeContentForTeacher() is a pure
// function of database state + the current wall clock.

import { toCamel } from '../utils/db.js';
import {
  SlotModel,
  ScheduleModel,
  ContentModel,
  UserModel,
  ROLES,
} from '../models/index.js';

export async function ensureSlot(subject) {
  const subj = String(subject).trim().toLowerCase();
  const existing = await SlotModel.findBySubject(subj);
  if (existing) return existing;
  try {
    return await SlotModel.insert(subj);
  } catch {
    // Race: another request may have inserted the same subject. Re-read.
    const again = await SlotModel.findBySubject(subj);
    if (again) return again;
    throw new Error('Failed to ensure slot');
  }
}

export async function listSlots() {
  return toCamel(await SlotModel.listAll());
}

export async function upsertSchedule({ contentId, slotId, durationMinutes = 5 }) {
  const existing = await ScheduleModel.findBinding(contentId, slotId);
  if (existing) {
    await ScheduleModel.updateDuration(existing.id, durationMinutes);
    return existing.id;
  }
  const nextOrder = (await ScheduleModel.maxRotationOrder(slotId)) + 1;
  const created = await ScheduleModel.insert({
    content_id: contentId,
    slot_id: slotId,
    rotation_order: nextOrder,
    duration: durationMinutes,
  });
  return created.id;
}

export async function removeSchedule(contentId) {
  await ScheduleModel.deleteForContent(contentId);
}

export async function listScheduleForSubject(subject) {
  const subj = String(subject).trim().toLowerCase();
  const slot = await SlotModel.findBySubject(subj);
  if (!slot) return [];
  return toCamel(await ScheduleModel.listForSlot(slot.id));
}

// Returns approved + currently-eligible content rows for one teacher,
// grouped by subject, sorted by rotation_order then created_at.
async function eligibleByTeacher(teacherId, now = new Date()) {
  const data = await ContentModel.approvedForTeacher(teacherId);
  const nowMs = now.getTime();
  const eligible = data.filter((row) => {
    if (row.start_time && nowMs < new Date(row.start_time).getTime()) return false;
    if (row.end_time && nowMs > new Date(row.end_time).getTime()) return false;
    return true;
  });

  const bySubject = new Map();
  for (const row of eligible) {
    if (!bySubject.has(row.subject)) bySubject.set(row.subject, []);
    bySubject.get(row.subject).push(row);
  }
  for (const arr of bySubject.values()) {
    arr.sort((a, b) => {
      const ra = a.schedule?.[0]?.rotation_order ?? 1e9;
      const rb = b.schedule?.[0]?.rotation_order ?? 1e9;
      if (ra !== rb) return ra - rb;
      return new Date(a.created_at) - new Date(b.created_at);
    });
  }
  return bySubject;
}

// Pick the active item within a single subject's rotation. Loops continuously
// using floor((now - anchor) / sumOfDurations).
function pickActive(items, now) {
  if (!items || items.length === 0) return null;
  const durations = items.map((i) => Math.max(1, i.rotation_minutes ?? i.schedule?.[0]?.duration ?? 5));
  const totalMin = durations.reduce((a, b) => a + b, 0);
  if (totalMin <= 0) return { item: items[0], index: 0, durationMin: 5, totalMin: 0 };

  const anchor = items
    .map((i) => new Date(i.approved_at || i.created_at).getTime())
    .reduce((a, b) => Math.min(a, b), Infinity);

  const elapsedMin = Math.max(0, (now.getTime() - anchor) / 60_000);
  const positionMin = elapsedMin % totalMin;

  let cursor = 0;
  for (let i = 0; i < items.length; i++) {
    cursor += durations[i];
    if (positionMin < cursor) {
      return {
        item: items[i],
        index: i,
        durationMin: durations[i],
        startsInLoopMin: cursor - durations[i],
        endsInLoopMin: cursor,
        totalMin,
      };
    }
  }
  return { item: items[items.length - 1], index: items.length - 1 };
}

export async function activeContentForTeacher(teacherId, now = new Date()) {
  const bySubject = await eligibleByTeacher(teacherId, now);
  const subjects = [];
  for (const [subject, items] of bySubject.entries()) {
    const picked = pickActive(items, now);
    if (!picked) continue;
    subjects.push({
      subject,
      active: toCamel(picked.item),
      rotation: {
        index: picked.index,
        total: items.length,
        currentDurationMinutes: picked.durationMin,
        loopTotalMinutes: picked.totalMin,
      },
    });
  }
  return subjects;
}

export async function activeContentForTeacherSubject(teacherId, subject, now = new Date()) {
  const subj = String(subject).trim().toLowerCase();
  const all = await activeContentForTeacher(teacherId, now);
  return all.find((s) => s.subject === subj) || null;
}

// Returns the teacher row if it exists & has the right role, else null.
// (Deliberately non-throwing: spec edge cases prefer empty payloads to errors.)
export async function findTeacher(teacherId) {
  try {
    const row = await UserModel.findById(teacherId);
    if (!row || row.role !== ROLES.TEACHER) return null;
    return row;
  } catch {
    return null;
  }
}
