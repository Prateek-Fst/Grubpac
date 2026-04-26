/**
 * @swagger
 * tags:
 *   name: Content
 *   description: Upload, list, approve, reject, delete
 */
import { Router } from 'express';
import * as ctrl from '../controllers/content.js';
import { requireAuth, requireRole } from '../middlewares/auth.js';
import { uploadSingle } from '../middlewares/upload.js';
import { asyncHandler } from '../utils/errors.js';

const router = Router();

/**
 * @swagger
 * /api/content/upload:
 *   post:
 *     summary: Teacher uploads a content item (multipart/form-data)
 *     tags: [Content]
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             required: [file, title, subject]
 *             properties:
 *               file:             { type: string, format: binary, description: jpg/png/gif up to 10MB }
 *               title:            { type: string }
 *               subject:          { type: string, example: maths }
 *               description:      { type: string }
 *               startTime:        { type: string, format: date-time }
 *               endTime:          { type: string, format: date-time }
 *               rotationMinutes:  { type: integer, example: 5 }
 *     responses:
 *       201: { description: Created content row (status=pending) }
 *       400: { description: Validation error }
 *       413: { description: File too large }
 */
router.post(
  '/upload',
  requireAuth,
  requireRole('teacher'),
  uploadSingle,
  asyncHandler(ctrl.upload)
);

/**
 * @swagger
 * /api/content:
 *   get:
 *     summary: List content (teacher sees own; principal sees all)
 *     tags: [Content]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: query
 *         name: status
 *         schema: { type: string, enum: [uploaded, pending, approved, rejected] }
 *       - in: query
 *         name: subject
 *         schema: { type: string }
 *       - in: query
 *         name: teacherId
 *         schema: { type: string, format: uuid }
 *         description: Principal-only filter
 *       - in: query
 *         name: page
 *         schema: { type: integer, default: 1 }
 *       - in: query
 *         name: pageSize
 *         schema: { type: integer, default: 20, maximum: 100 }
 *     responses:
 *       200: { description: Paginated list }
 */
router.get('/', requireAuth, asyncHandler(ctrl.list));

/**
 * @swagger
 * /api/content/pending:
 *   get:
 *     summary: List pending content (principal only)
 *     tags: [Content]
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200: { description: Paginated list of pending items }
 */
router.get('/pending', requireAuth, requireRole('principal'), asyncHandler(ctrl.pendingForPrincipal));

/**
 * @swagger
 * /api/content/slots:
 *   get:
 *     summary: List subject slots
 *     tags: [Content]
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200: { description: Slots }
 */
router.get('/slots', requireAuth, asyncHandler(ctrl.slots));

/**
 * @swagger
 * /api/content/schedule/{subject}:
 *   get:
 *     summary: List the rotation schedule for a subject
 *     tags: [Content]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: subject
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200: { description: Schedule entries }
 */
router.get('/schedule/:subject', requireAuth, asyncHandler(ctrl.scheduleForSubject));

/**
 * @swagger
 * /api/content/{id}:
 *   get:
 *     summary: Get a single content row
 *     tags: [Content]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200: { description: Content }
 *       404: { description: Not found }
 */
router.get('/:id', requireAuth, asyncHandler(ctrl.detail));

/**
 * @swagger
 * /api/content/{id}/approve:
 *   post:
 *     summary: Approve a content item (principal only)
 *     tags: [Content]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               rotationMinutes: { type: integer, example: 5 }
 *     responses:
 *       200: { description: Approved content }
 *       400: { description: Already approved or invalid input }
 */
router.post('/:id/approve', requireAuth, requireRole('principal'), asyncHandler(ctrl.approve));

/**
 * @swagger
 * /api/content/{id}/reject:
 *   post:
 *     summary: Reject a content item with a reason (principal only)
 *     tags: [Content]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [reason]
 *             properties:
 *               reason: { type: string }
 *     responses:
 *       200: { description: Rejected content }
 *       400: { description: Missing reason }
 */
router.post('/:id/reject', requireAuth, requireRole('principal'), asyncHandler(ctrl.reject));

/**
 * @swagger
 * /api/content/{id}:
 *   delete:
 *     summary: Delete a content item (owner-teacher or principal)
 *     tags: [Content]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200: { description: Deleted }
 *       403: { description: Not owner }
 *       404: { description: Not found }
 */
router.delete('/:id', requireAuth, asyncHandler(ctrl.destroy));

export default router;
