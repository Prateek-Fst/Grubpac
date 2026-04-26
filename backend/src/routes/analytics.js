/**
 * @swagger
 * tags:
 *   name: Analytics
 *   description: Usage analytics (principal only)
 */
import { Router } from 'express';
import * as ctrl from '../controllers/analytics.js';
import { requireAuth, requireRole } from '../middlewares/auth.js';
import { asyncHandler } from '../utils/errors.js';

const router = Router();

/**
 * @swagger
 * /api/analytics/subjects:
 *   get:
 *     summary: Most-viewed subjects
 *     tags: [Analytics]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: query
 *         name: since
 *         required: false
 *         schema: { type: string, format: date-time }
 *     responses:
 *       200: { description: Sorted list of subjects with view counts }
 */
router.get('/subjects', requireAuth, requireRole('principal'), asyncHandler(ctrl.subjects));

/**
 * @swagger
 * /api/analytics/usage:
 *   get:
 *     summary: Top content by view count
 *     tags: [Analytics]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: query
 *         name: teacherId
 *         schema: { type: string, format: uuid }
 *       - in: query
 *         name: subject
 *         schema: { type: string }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, default: 20 }
 *     responses:
 *       200: { description: Items list }
 */
router.get('/usage', requireAuth, requireRole('principal'), asyncHandler(ctrl.usage));

/**
 * @swagger
 * /api/analytics/teachers:
 *   get:
 *     summary: Per-teacher activity (uploads, approvals, rejections)
 *     tags: [Analytics]
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200: { description: Per-teacher counts }
 */
router.get('/teachers', requireAuth, requireRole('principal'), asyncHandler(ctrl.teachers));

export default router;
