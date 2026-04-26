/**
 * @swagger
 * tags:
 *   name: Public
 *   description: Student-facing broadcasting endpoint (no auth)
 */
import { Router } from 'express';
import * as ctrl from '../controllers/publicLive.js';
import { publicLiveLimiter } from '../middlewares/rateLimit.js';
import { asyncHandler } from '../utils/errors.js';

const router = Router();

/**
 * @swagger
 * /content/live/{teacherId}:
 *   get:
 *     summary: Public broadcast – currently active content for one teacher
 *     description: |
 *       Returns the live content per subject for a single teacher, applying
 *       approval, time-window, and rotation rules. Returns `{"message": "No
 *       content available", "subjects": []}` when nothing is live.
 *     tags: [Public]
 *     parameters:
 *       - in: path
 *         name: teacherId
 *         required: true
 *         schema: { type: string, format: uuid }
 *       - in: query
 *         name: subject
 *         required: false
 *         schema: { type: string }
 *         description: Optional subject filter (e.g. "maths")
 *     responses:
 *       200:
 *         description: Active content (possibly empty)
 *       429:
 *         description: Rate limit exceeded
 */
router.get('/live/:teacherId', publicLiveLimiter, asyncHandler(ctrl.liveForTeacher));

export default router;
