import { listTeachers, getUserById } from '../services/users.js';

export async function teachers(_req, res) {
  res.json({ teachers: await listTeachers() });
}

export async function show(req, res) {
  res.json({ user: await getUserById(req.params.id) });
}
