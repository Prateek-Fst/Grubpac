import rateLimit from 'express-rate-limit';
import { config } from '../utils/config.js';

// Rate-limit the public broadcasting endpoint. Keyed on IP + teacherId so a
// single misbehaving client can't drown out the others, but normal classrooms
// are unaffected.
export const publicLiveLimiter = rateLimit({
  windowMs: config.rateLimit.windowMs,
  max: config.rateLimit.max,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `${req.ip}:${req.params.teacherId || 'unknown'}`,
  message: { error: 'Too many requests, please try again later.' },
});
