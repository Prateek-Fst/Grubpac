/**
 * @swagger
 * tags:
 *   name: Auth
 *   description: Registration, login, current user
 */
import { Router } from 'express';
import * as ctrl from '../controllers/auth.js';
import { requireAuth } from '../middlewares/auth.js';
import { asyncHandler } from '../utils/errors.js';

const router = Router();

/**
 * @swagger
 * /api/auth/register:
 *   post:
 *     summary: Register a new user (principal or teacher)
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name, email, password, role]
 *             properties:
 *               name:     { type: string, example: "Asha Rao" }
 *               email:    { type: string, example: "asha@school.test" }
 *               password: { type: string, example: "Password1!" }
 *               role:     { type: string, enum: [principal, teacher] }
 *     responses:
 *       201: { description: User created with JWT }
 *       400: { description: Validation error }
 *       409: { description: Email already registered }
 */
router.post('/register', asyncHandler(ctrl.register));

/**
 * @swagger
 * /api/auth/login:
 *   post:
 *     summary: Log in with email + password, returns JWT
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email, password]
 *             properties:
 *               email:    { type: string }
 *               password: { type: string }
 *     responses:
 *       200: { description: User + token }
 *       401: { description: Invalid credentials }
 */
router.post('/login', asyncHandler(ctrl.login));

/**
 * @swagger
 * /api/auth/me:
 *   get:
 *     summary: Return the currently authenticated user
 *     tags: [Auth]
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200: { description: Current user }
 *       401: { description: Missing or invalid token }
 */
router.get('/me', requireAuth, asyncHandler(ctrl.me));

export default router;
