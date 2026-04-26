import { registerUser, authenticate } from '../services/users.js';
import { signToken } from '../middlewares/auth.js';

export async function register(req, res) {
  const user = await registerUser(req.body || {});
  const token = signToken(user);
  res.status(201).json({ user, token });
}

export async function login(req, res) {
  const user = await authenticate(req.body || {});
  const token = signToken(user);
  res.json({ user, token });
}

export async function me(req, res) {
  res.json({ user: req.user });
}
