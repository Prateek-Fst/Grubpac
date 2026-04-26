// Seed script – inserts a principal and two teachers with bcrypt-hashed passwords.
// Usage: `node db/seed.js`  (requires SUPABASE_URL + SUPABASE_ANON_KEY in .env)

import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { createClient } from '@supabase/supabase-js';

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;
if (!url || !key) {
  console.error('SUPABASE_URL or SUPABASE_ANON_KEY missing in .env');
  process.exit(1);
}
const sb = createClient(url, key, { auth: { persistSession: false } });

const PASSWORD = 'Password1!';
const hash = await bcrypt.hash(PASSWORD, 10);

const seeds = [
  { name: 'Principal Admin', email: 'principal@school.test', role: 'principal' },
  { name: 'Maths Teacher',   email: 'maths@school.test',     role: 'teacher'   },
  { name: 'Science Teacher', email: 'science@school.test',   role: 'teacher'   },
];

for (const s of seeds) {
  const { data: existing } = await sb.from('users').select('id').eq('email', s.email).maybeSingle();
  if (existing) {
    console.log(`✓ ${s.email} already exists (id=${existing.id})`);
    continue;
  }
  const { data, error } = await sb
    .from('users')
    .insert({ ...s, password_hash: hash })
    .select('id, email, role')
    .single();
  if (error) {
    console.error(`✗ failed to seed ${s.email}: ${error.message}`);
    process.exit(1);
  }
  console.log(`+ created ${data.email} (${data.role}, id=${data.id})`);
}

console.log(`\nAll seeded users share the password: ${PASSWORD}`);
console.log('You can now POST /api/auth/login with any seeded email.');
