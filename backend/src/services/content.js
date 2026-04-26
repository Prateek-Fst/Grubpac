// Content service – business logic on top of the content model.

import { toCamel } from '../utils/db.js';
import { badRequest, forbidden, notFound } from '../utils/errors.js';
import { saveUpload } from '../utils/storage.js';
import { cacheDel } from '../utils/redis.js';
import { ContentModel, ViewModel, STATUSES, STATUS_VALUES } from '../models/index.js';
import { ensureSlot, upsertSchedule, removeSchedule } from './scheduling.js';

const STATUS_SET = new Set(STATUS_VALUES);

function parseTime(label, value) {
  if (value == null || value === '') return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw badRequest(`${label} must be a valid ISO timestamp`);
  return d.toISOString();
}

function normaliseSubject(subject) {
  if (!subject) return null;
  return String(subject).trim().toLowerCase();
}

export async function createContent({
  teacher,
  title,
  description,
  subject,
  startTime,
  endTime,
  rotationMinutes,
  file,
}) {
  if (!file) throw badRequest('file is required');
  if (!title || !String(title).trim()) throw badRequest('title is required');
  const subj = normaliseSubject(subject);
  if (!subj) throw badRequest('subject is required');

  const start = parseTime('startTime', startTime);
  const end = parseTime('endTime', endTime);
  if (start && end && new Date(end) <= new Date(start)) {
    throw badRequest('endTime must be after startTime');
  }

  const rotation = rotationMinutes == null || rotationMinutes === ''
    ? null
    : Number(rotationMinutes);
  if (rotation != null && (!Number.isFinite(rotation) || rotation <= 0)) {
    throw badRequest('rotationMinutes must be a positive number');
  }

  const { filePath, fileUrl } = await saveUpload({
    buffer: file.buffer,
    originalName: file.originalname,
    mimeType: file.mimetype,
  });

  const created = await ContentModel.insert({
    title: String(title).trim(),
    description: description ? String(description).trim() : null,
    subject: subj,
    file_path: filePath,
    file_url: fileUrl,
    file_type: file.mimetype,
    file_size: file.size,
    uploaded_by: teacher.id,
    status: STATUSES.PENDING,
    start_time: start,
    end_time: end,
    rotation_minutes: rotation,
  });

  await ensureSlot(subj);
  await cacheDel(`live:${teacher.id}:`);
  return toCamel(created);
}

export async function listContent({
  requester,
  status,
  subject,
  teacherId,
  page = 1,
  pageSize = 20,
}) {
  page = Math.max(1, Number(page) || 1);
  pageSize = Math.min(100, Math.max(1, Number(pageSize) || 20));
  if (status && !STATUS_SET.has(status)) {
    throw badRequest(`status must be one of ${[...STATUS_SET].join(', ')}`);
  }

  const { items, count } = await ContentModel.list({
    status,
    subject: subject ? normaliseSubject(subject) : undefined,
    teacherId: requester.role === 'teacher' ? undefined : teacherId,
    ownerOnly: requester.role === 'teacher' ? requester.id : null,
    page,
    pageSize,
  });

  return {
    items: toCamel(items),
    page,
    pageSize,
    total: count,
    totalPages: count ? Math.ceil(count / pageSize) : 0,
  };
}

export async function getContent(id) {
  const row = await ContentModel.findById(id, { join: true });
  if (!row) throw notFound('Content not found');
  return toCamel(row);
}

export async function approveContent({ id, principal, rotationMinutes }) {
  const row = await ContentModel.findById(id);
  if (!row) throw notFound('Content not found');
  if (row.status === STATUSES.APPROVED) throw badRequest('Content is already approved');

  const updates = {
    status: STATUSES.APPROVED,
    approved_by: principal.id,
    approved_at: new Date().toISOString(),
    rejection_reason: null,
  };
  if (rotationMinutes != null && rotationMinutes !== '') {
    const r = Number(rotationMinutes);
    if (!Number.isFinite(r) || r <= 0) throw badRequest('rotationMinutes must be a positive number');
    updates.rotation_minutes = r;
  }

  const updated = await ContentModel.update(id, updates);
  const slot = await ensureSlot(row.subject);
  await upsertSchedule({
    contentId: updated.id,
    slotId: slot.id,
    durationMinutes: updated.rotation_minutes ?? 5,
  });

  await cacheDel(`live:${row.uploaded_by}:`);
  return toCamel(updated);
}

export async function rejectContent({ id, principal, reason }) {
  if (!reason || !String(reason).trim()) {
    throw badRequest('rejection reason is required');
  }
  const row = await ContentModel.findById(id);
  if (!row) throw notFound('Content not found');

  const updated = await ContentModel.update(id, {
    status: STATUSES.REJECTED,
    rejection_reason: String(reason).trim(),
    approved_by: principal.id,
    approved_at: new Date().toISOString(),
  });
  await removeSchedule(id);
  await cacheDel(`live:${row.uploaded_by}:`);
  return toCamel(updated);
}

export async function deleteContent({ id, requester }) {
  const row = await ContentModel.findById(id);
  if (!row) throw notFound('Content not found');
  if (requester.role !== 'principal' && row.uploaded_by !== requester.id) {
    throw forbidden('You can only delete your own content');
  }
  await ContentModel.remove(id);
  await cacheDel(`live:${row.uploaded_by}:`);
  return { id };
}

export async function incrementViewCount(id) {
  await ContentModel.bumpViewCount(id);
}

export async function logView({ contentId, teacherId, subject, ip, userAgent }) {
  await ViewModel.insert({ contentId, teacherId, subject, ip, userAgent });
}
