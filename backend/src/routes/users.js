/**
 * @swagger
 * tags:
 *   name: Users
 *   description: Teacher directory + user lookup
 */
import { Router } from 'express';
import * as ctrl from '../controllers/users.js';
import { requireAuth, requireRole } from '../middlewares/auth.js';
import { asyncHandler } from '../utils/errors.js';

const router = Router();

/**
 * @swagger
 * /api/users/teachers:
 *   get:
 *     summary: List all teachers (auth required)
 *     tags: [Users]
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200: { description: Array of teachers }
 */
router.get('/teachers', requireAuth, asyncHandler(ctrl.teachers));

/**
 * @swagger
 * /api/users/{id}:
 *   get:
 *     summary: Look up a user by id (principal only)
 *     tags: [Users]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200: { description: User }
 *       404: { description: User not found }
 */
router.get('/:id', requireAuth, requireRole('principal'), asyncHandler(ctrl.show));

export default router;
