import {
  createContent,
  listContent,
  getContent,
  approveContent,
  rejectContent,
  deleteContent,
} from '../services/content.js';
import { listSlots, listScheduleForSubject } from '../services/scheduling.js';
import { badRequest } from '../utils/errors.js';

export async function upload(req, res) {
  const { title, description, subject, startTime, endTime, rotationMinutes } = req.body || {};
  const created = await createContent({
    teacher: req.user,
    title,
    description,
    subject,
    startTime,
    endTime,
    rotationMinutes,
    file: req.file,
  });
  res.status(201).json({ content: created });
}

export async function list(req, res) {
  const { status, subject, teacherId, page, pageSize } = req.query;
  const result = await listContent({
    requester: req.user,
    status,
    subject,
    teacherId,
    page,
    pageSize,
  });
  res.json(result);
}

export async function pendingForPrincipal(req, res) {
  const result = await listContent({
    requester: req.user,
    status: 'pending',
    subject: req.query.subject,
    teacherId: req.query.teacherId,
    page: req.query.page,
    pageSize: req.query.pageSize,
  });
  res.json(result);
}

export async function detail(req, res) {
  const item = await getContent(req.params.id);
  // Teachers can only view their own; principal can view all.
  if (req.user.role === 'teacher' && item.uploadedBy !== req.user.id) {
    throw badRequest('Forbidden');
  }
  res.json({ content: item });
}

export async function approve(req, res) {
  const updated = await approveContent({
    id: req.params.id,
    principal: req.user,
    rotationMinutes: req.body?.rotationMinutes,
  });
  res.json({ content: updated });
}

export async function reject(req, res) {
  const updated = await rejectContent({
    id: req.params.id,
    principal: req.user,
    reason: req.body?.reason,
  });
  res.json({ content: updated });
}

export async function destroy(req, res) {
  const result = await deleteContent({ id: req.params.id, requester: req.user });
  res.json(result);
}

export async function slots(_req, res) {
  res.json({ slots: await listSlots() });
}

export async function scheduleForSubject(req, res) {
  res.json({ subject: req.params.subject, schedule: await listScheduleForSubject(req.params.subject) });
}
