// Single source of truth for table names and enumerated values.
// Keeping these as constants prevents typos like 'Users' vs 'users' or
// 'aproved' vs 'approved' from shipping to production.

export const TABLES = Object.freeze({
  USERS:            'users',
  CONTENT:          'content',
  CONTENT_SLOTS:    'content_slots',
  CONTENT_SCHEDULE: 'content_schedule',
  CONTENT_VIEWS:    'content_views',
});

export const ROLES = Object.freeze({
  PRINCIPAL: 'principal',
  TEACHER:   'teacher',
});

export const STATUSES = Object.freeze({
  UPLOADED: 'uploaded',
  PENDING:  'pending',
  APPROVED: 'approved',
  REJECTED: 'rejected',
});

export const ROLE_VALUES   = Object.values(ROLES);
export const STATUS_VALUES = Object.values(STATUSES);
