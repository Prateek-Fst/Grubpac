import { subjectAnalytics, contentUsage, teacherActivity } from '../services/analytics.js';

export async function subjects(req, res) {
  const since = req.query.since ? new Date(req.query.since).toISOString() : null;
  res.json({ subjects: await subjectAnalytics({ since }) });
}

export async function usage(req, res) {
  const items = await contentUsage({
    teacherId: req.query.teacherId,
    subject: req.query.subject,
    limit: req.query.limit,
  });
  res.json({ items });
}

export async function teachers(_req, res) {
  res.json({ teachers: await teacherActivity() });
}
