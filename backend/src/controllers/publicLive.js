import {
  activeContentForTeacher,
  activeContentForTeacherSubject,
  findTeacher,
} from '../services/scheduling.js';
import { incrementViewCount, logView } from '../services/content.js';
import { cacheGet, cacheSet } from '../utils/redis.js';
import { config } from '../utils/config.js';

// GET /content/live/:teacherId
// Optional ?subject=maths to filter to a single subject.
export async function liveForTeacher(req, res) {
  const { teacherId } = req.params;
  const subjectFilter = req.query.subject ? String(req.query.subject).toLowerCase() : null;
  const cacheKey = `live:${teacherId}:${subjectFilter || 'all'}`;

  const cached = await cacheGet(cacheKey);
  if (cached) {
    res.set('X-Cache', 'HIT');
    fireAndForgetView(cached, req, teacherId);
    return res.json(cached);
  }

  // Spec edge-case philosophy: prefer empty payloads to error responses.
  // Invalid teacher / subject / no live content all collapse to the same
  // shape, so student clients only need one render path.
  const empty = (extra = {}) => ({
    teacherId,
    generatedAt: new Date().toISOString(),
    subjects: [],
    message: 'No content available',
    ...extra,
  });

  const teacher = await findTeacher(teacherId);
  if (!teacher) {
    res.set('X-Cache', 'MISS');
    return res.json(empty());
  }

  const now = new Date();
  let payload;
  if (subjectFilter) {
    const single = await activeContentForTeacherSubject(teacherId, subjectFilter, now);
    payload = single
      ? {
          teacherId,
          generatedAt: now.toISOString(),
          subjects: [single],
          message: null,
        }
      : empty();
  } else {
    const subjects = await activeContentForTeacher(teacherId, now);
    payload = {
      teacherId,
      generatedAt: now.toISOString(),
      subjects,
      message: subjects.length ? null : 'No content available',
    };
  }

  await cacheSet(cacheKey, payload, config.redis.liveCacheTtl);
  res.set('X-Cache', 'MISS');
  fireAndForgetView(payload, req, teacherId);
  res.json(payload);
}

function fireAndForgetView(payload, req, teacherId) {
  if (!payload?.subjects?.length) return;
  const ip = req.ip;
  const ua = req.get('user-agent') || null;
  for (const s of payload.subjects) {
    if (!s?.active?.id) continue;
    incrementViewCount(s.active.id).catch(() => {});
    logView({
      contentId: s.active.id,
      teacherId,
      subject: s.subject,
      ip,
      userAgent: ua,
    }).catch(() => {});
  }
}
