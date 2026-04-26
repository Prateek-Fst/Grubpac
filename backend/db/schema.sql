-- ─────────────────────────────────────────────────────────────────────────────
-- Content Broadcasting System – Postgres / Supabase schema
--
-- HOW TO APPLY: open Supabase → SQL Editor → New query → paste this file → Run.
-- This file is idempotent (`if not exists`), so it is safe to re-run.
-- ─────────────────────────────────────────────────────────────────────────────

create extension if not exists "pgcrypto";

-- ─────────────────────────────────────────────────────────────────────────────
-- USERS  (principal / teacher)
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.users (
  id              uuid primary key default gen_random_uuid(),
  name            text not null,
  email           text unique not null,
  password_hash   text not null,
  role            text not null check (role in ('principal', 'teacher')),
  created_at      timestamptz not null default now()
);

create index if not exists users_email_idx on public.users (email);
create index if not exists users_role_idx  on public.users (role);

-- ─────────────────────────────────────────────────────────────────────────────
-- CONTENT
-- status lifecycle: uploaded → pending → approved | rejected
-- We start uploads at 'pending' (uploaded == pending in our flow) so the
-- principal sees them immediately. The 'uploaded' status is kept for
-- compatibility with the spec's lifecycle wording.
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.content (
  id                uuid primary key default gen_random_uuid(),
  title             text not null,
  description       text,
  subject           text not null,
  file_path         text not null,
  file_url          text,
  file_type         text not null,
  file_size         bigint not null,
  uploaded_by       uuid not null references public.users(id) on delete cascade,
  status            text not null default 'pending'
                    check (status in ('uploaded', 'pending', 'approved', 'rejected')),
  rejection_reason  text,
  approved_by       uuid references public.users(id) on delete set null,
  approved_at       timestamptz,
  start_time        timestamptz,
  end_time          timestamptz,
  rotation_minutes  integer,
  view_count        bigint not null default 0,
  created_at        timestamptz not null default now()
);

create index if not exists content_status_idx       on public.content (status);
create index if not exists content_subject_idx      on public.content (subject);
create index if not exists content_uploaded_by_idx  on public.content (uploaded_by);
create index if not exists content_window_idx       on public.content (start_time, end_time);

-- ─────────────────────────────────────────────────────────────────────────────
-- CONTENT SLOTS  (one per subject; created on demand)
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.content_slots (
  id          uuid primary key default gen_random_uuid(),
  subject     text unique not null,
  created_at  timestamptz not null default now()
);

create index if not exists content_slots_subject_idx on public.content_slots (subject);

-- ─────────────────────────────────────────────────────────────────────────────
-- CONTENT SCHEDULE  (rotation order + per-content duration)
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.content_schedule (
  id              uuid primary key default gen_random_uuid(),
  content_id      uuid not null references public.content(id) on delete cascade,
  slot_id         uuid not null references public.content_slots(id) on delete cascade,
  rotation_order  integer not null default 0,
  duration        integer not null default 5, -- minutes
  created_at      timestamptz not null default now(),
  unique (content_id, slot_id)
);

create index if not exists content_schedule_slot_idx
  on public.content_schedule (slot_id, rotation_order);

-- ─────────────────────────────────────────────────────────────────────────────
-- CONTENT VIEWS  (analytics – every public hit logs one row)
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.content_views (
  id          uuid primary key default gen_random_uuid(),
  content_id  uuid references public.content(id) on delete cascade,
  teacher_id  uuid references public.users(id) on delete set null,
  subject     text,
  viewed_at   timestamptz not null default now(),
  ip          text,
  user_agent  text
);

create index if not exists content_views_subject_idx    on public.content_views (subject);
create index if not exists content_views_teacher_idx    on public.content_views (teacher_id);
create index if not exists content_views_viewed_at_idx  on public.content_views (viewed_at);

-- ─────────────────────────────────────────────────────────────────────────────
-- RLS: disabled – the backend is a trusted intermediary and enforces RBAC
-- in middleware. Clients never talk to Supabase directly.
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.users            disable row level security;
alter table public.content          disable row level security;
alter table public.content_slots    disable row level security;
alter table public.content_schedule disable row level security;
alter table public.content_views    disable row level security;

-- ─────────────────────────────────────────────────────────────────────────────
-- SEED USERS
-- Apply this schema first, then run `node db/seed.js` to populate seed users
-- (one principal + two teachers) with bcrypt-hashed passwords.
-- ─────────────────────────────────────────────────────────────────────────────
