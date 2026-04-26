import bcrypt from 'bcryptjs';
import { toCamel } from '../utils/db.js';
import { badRequest, conflict, notFound, unauthorized } from '../utils/errors.js';
import { UserModel, ROLES, ROLE_VALUES } from '../models/index.js';

const VALID_ROLES = new Set(ROLE_VALUES);

function publicUser(row) {
  if (!row) return row;
  const { password_hash, ...rest } = row;
  return toCamel(rest);
}

export async function registerUser({ name, email, password, role }) {
  if (!name || !email || !password || !role) {
    throw badRequest('name, email, password, role are required');
  }
  if (!VALID_ROLES.has(role)) {
    throw badRequest(`role must be one of: ${[...VALID_ROLES].join(', ')}`);
  }
  if (password.length < 8) throw badRequest('password must be at least 8 characters');

  const existing = await UserModel.findByEmail(email);
  if (existing) throw conflict('Email already registered');

  const password_hash = await bcrypt.hash(password, 10);
  const created = await UserModel.create({ name, email, password_hash, role });
  return publicUser(created);
}

export async function authenticate({ email, password }) {
  if (!email || !password) throw badRequest('email and password are required');
  const row = await UserModel.findByEmail(email);
  if (!row) throw unauthorized('Invalid credentials');
  const ok = await bcrypt.compare(password, row.password_hash);
  if (!ok) throw unauthorized('Invalid credentials');
  return publicUser(row);
}

export async function getUserById(id) {
  const row = await UserModel.findById(id);
  if (!row) throw notFound('User not found');
  return publicUser(row);
}

export async function listTeachers() {
  const rows = await UserModel.listByRole(ROLES.TEACHER);
  return toCamel(rows);
}
