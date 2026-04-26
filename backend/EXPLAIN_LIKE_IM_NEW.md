# Explain Like I'm New

A plain-English walkthrough of this assignment. No jargon. Lots of examples.

---

## 1. The core idea, in one paragraph

A school wants to stop printing question papers and announcements. Instead,
**teachers upload images** (jpg/png/gif) from their phone, the **principal
clicks Approve**, and **students open a webpage on their phones** that shows
whichever image is "live" right now for their teacher. Different subjects
(maths, science, …) take turns on screen — like a slideshow that loops
forever. That's it. Everything in this codebase exists to make that one
sentence work.

---

## 2. The world we're modeling

Imagine a real classroom:

- **Mrs. Sharma** (a teacher) takes a photo of three maths worksheets:
  Worksheet A, Worksheet B, Worksheet C.
- She wants each worksheet to show on the students' phones for **5 minutes**,
  then move to the next one.
- After Worksheet C, it loops back to A. Forever.
- She also has two science announcements (X and Y) — these run their own
  separate loop, on their own subject channel.
- The principal, **Mr. Verma**, has to approve every worksheet before
  students can see it. If he rejects one, he tells her why ("blurry photo").
- Mrs. Sharma can also say "this worksheet is only valid between 9 AM and
  10 AM today" — outside that window, the system skips it.

Now: how do we store that in a database, and how do we figure out *which
exact image is live at 9:43 AM*? That's the assignment.

---

## 3. The 5 tables (and why each one exists)

We use 5 tables. Read them top-to-bottom and think of them like Excel
sheets.

### Table 1 — `users`

| id | name        | email                  | password_hash | role      | created_at |
| -- | ----------- | ---------------------- | ------------- | --------- | ---------- |
| u1 | Mr. Verma   | principal@school.test  | $2a$10$…      | principal | …          |
| u2 | Mrs. Sharma | maths@school.test      | $2a$10$…      | teacher   | …          |
| u3 | Mr. Iyer    | science@school.test    | $2a$10$…      | teacher   | …          |

Just everyone who can log in. The `role` column is what makes RBAC work — a
`teacher` cannot click Approve, a `principal` cannot Upload.

### Table 2 — `content`

This is the main table. **One row = one image Mrs. Sharma uploaded.**

| id | title       | subject  | uploaded_by | status   | start_time | end_time | rotation_minutes | file_url       | rejection_reason |
| -- | ----------- | -------- | ----------- | -------- | ---------- | -------- | ---------------- | -------------- | ---------------- |
| c1 | Worksheet A | maths    | u2          | approved | (null)     | (null)   | 5                | /uploads/a.jpg | null             |
| c2 | Worksheet B | maths    | u2          | approved | (null)     | (null)   | 5                | /uploads/b.jpg | null             |
| c3 | Worksheet C | maths    | u2          | pending  | (null)     | (null)   | 5                | /uploads/c.jpg | null             |
| c4 | Algebra Q   | maths    | u2          | rejected | …          | …        | 5                | /uploads/d.jpg | "Image is blurry"|
| c5 | Notice X    | science  | u3          | approved | …          | …        | 5                | /uploads/x.jpg | null             |

Notice:

- `uploaded_by = u2` is a foreign key — it points to Mrs. Sharma's row in
  `users`. That's how the system knows whose content this is.
- `status` is the lifecycle: `pending` → `approved` (or `rejected`).
- Only **approved** rows are shown to students. The others sit in the queue.
- `rejection_reason` only fills in when `status = 'rejected'`.
- `start_time` / `end_time` are optional. If both are null, the image
  becomes live the moment it's approved.

### Table 3 — `content_slots`

A **slot** is just a row that says "we know about this subject."

| id | subject  | created_at |
| -- | -------- | ---------- |
| s1 | maths    | …          |
| s2 | science  | …          |

That's it. The first time anyone uploads with `subject = "maths"`, we
auto-create a row in `content_slots`. Think of it as a label maker — it
gives every subject a stable `id` (s1, s2, …) so other tables can point at
it.

> Why not just use the subject string everywhere? Because joining on a
> uuid (`s1`) is faster, smaller, and prevents typos like "maths " vs "maths".

### Table 4 — `content_schedule`

This is the **rotation order** table. **One row = "this content occupies
this position in this subject's loop."**

| id | content_id | slot_id | rotation_order | duration |
| -- | ---------- | ------- | -------------- | -------- |
| r1 | c1         | s1      | 0              | 5        |
| r2 | c2         | s1      | 1              | 5        |
| r3 | c5         | s2      | 0              | 5        |

Read row r1: "Content c1 (Worksheet A) is at position **0** in slot s1
(maths) and lasts **5** minutes."
Row r2: "Content c2 (Worksheet B) is at position **1** in maths, also 5
minutes."

So maths is currently a 2-item loop: A → B → A → B → … (because Worksheet C
is still `pending`, it isn't in this table yet).

When Mr. Verma clicks Approve on Worksheet C, we'll add:
| r4 | c3 | s1 | 2 | 5 |

Now maths is a 3-item loop: A → B → C → A → B → C → …

If he later clicks Reject on Worksheet B, we **delete** row r2 from this
table. The loop becomes A → C → A → C → … instantly. No background job.

### Table 5 — `content_views`

Every time a student opens the page and sees a live image, we log a row
here. This is purely for analytics ("which subject is most popular?").

| id | content_id | teacher_id | subject | viewed_at | ip          |
| -- | ---------- | ---------- | ------- | --------- | ----------- |
| v1 | c1         | u2         | maths   | 09:43:12  | 1.2.3.4     |

Nothing fancy. The `/api/analytics/subjects` endpoint just counts these
rows grouped by subject.

---

## 4. How the tables connect (in plain English)

```
              users
                │
                │  (a teacher uploads…)
                ▼
              content  ──┐
                │        │
                │        │  (when approved, it's bound into a rotation)
                │        ▼
                │   content_schedule  ───►  content_slots
                │                            (one per subject)
                │
                │  (every public hit logs an analytics row)
                ▼
            content_views
```

Worded as sentences:

- Every `content` row has an `uploaded_by` pointing to a `users` row.
  → "this image belongs to this teacher."
- Every `content_schedule` row has a `content_id` pointing to a `content`
  row, AND a `slot_id` pointing to a `content_slots` row.
  → "this image, at this position, in this subject's loop."
- `content_views` is an append-only log keyed by `content_id` + `teacher_id`
  + `subject` for analytics queries.

---

## 5. "But Supabase doesn't have models, right?"

Right — Supabase is **just Postgres**. It has tables, rows, columns. No
classes, no ORM, no `Model.save()` like in Django/Rails/Mongoose.

So why does our codebase have a `models/` folder?

Because typing this everywhere is bug-prone:

```js
const { data } = await supabase.from('users').select('*').eq('email', x);
```

Two months from now someone will type `'usrs'` or `'Users'` and ship a
404. Or someone will return `password_hash` to the frontend by accident.

Our `models/` folder solves that with **plain helper functions** — no magic,
no inheritance, no ORM:

```js
// src/models/User.js
export async function findByEmail(email) {
  const { data, error } = await supabase
    .from('users')                  // ← table name in ONE place
    .select('*')
    .eq('email', email)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}
```

So in the rest of the codebase we just write:

```js
const user = await UserModel.findByEmail('maths@school.test');
```

That's all "models" means in this project: **a folder of functions that
know how to talk to one specific table**. The table name is spelled out
exactly once. Tomorrow if we move from Supabase to raw Postgres or Prisma,
only this folder changes.

> **TL;DR:** Models in this codebase = "the file that owns the SQL for one
> table." Not classes. Not magic. Just functions.

---

## 6. What is `rotation_order`? (with an example)

`rotation_order` is just an integer that says **"who goes first?"** within
one subject's loop.

Imagine the maths slot has these schedule rows:

| content              | rotation_order | duration |
| -------------------- | -------------- | -------- |
| Worksheet A          | 0              | 5        |
| Worksheet B          | 1              | 5        |
| Worksheet C          | 2              | 5        |

We sort by `rotation_order` and that's the playback order:

```
0 → 1 → 2 → 0 → 1 → 2 → 0 → 1 → 2 → …
A → B → C → A → B → C → A → B → C → …
```

When a brand-new content is approved, we look up the current max
`rotation_order` for that slot and append the new one at `max + 1`. That's
the only purpose of this column.

Could we have used `created_at` instead? Yes — but then a teacher couldn't
ever **reorder** her items. With an explicit integer column, a future
"drag-to-reorder" UI just updates these numbers.

---

## 7. The HEART of the assignment: how do we know what's "live right now"?

This is the part the spec calls "VERY IMPORTANT." Let me walk through it
with a real example.

### Setup

It's **9:00:00 AM**. Mrs. Sharma's maths slot has three approved items, all
approved at 9:00:00:

| pos | content     | duration |
| --- | ----------- | -------- |
| 0   | Worksheet A | 5 min    |
| 1   | Worksheet B | 5 min    |
| 2   | Worksheet C | 5 min    |

The full loop length is `5 + 5 + 5 = 15 minutes`.

### Question: at 9:07:30 AM, what should a student see?

The algorithm:

1. **How long since the loop started?**
   `9:07:30 - 9:00:00 = 7.5 minutes`.
2. **Where am I inside the loop?**
   `7.5 % 15 = 7.5 minutes`. (Mod by loop length so we wrap forever.)
3. **Walk the items, accumulating durations:**
   - After A, cursor = 5.   Is 7.5 < 5? No, keep going.
   - After B, cursor = 10.  Is 7.5 < 10? **Yes** → answer is B.

So the student sees **Worksheet B**.

### Question: at 9:23:00 AM (loop has restarted)?

1. `9:23 - 9:00 = 23 minutes`.
2. `23 % 15 = 8 minutes`.
3. Walk: A (cursor 5), B (cursor 10). `8 < 10` → **Worksheet B**.

The math just keeps working. Forever.

### Question: at 9:25:00 AM?

1. `25 minutes`.
2. `25 % 15 = 10`.
3. Walk: A (cursor 5), B (cursor 10). `10 < 10`? **No.** C (cursor 15).
   `10 < 15`? **Yes** → **Worksheet C**.

Perfect — exactly 10 minutes into the loop, we just rolled into C.

### What if Mrs. Sharma uploads at different times?

We need a stable starting point ("the anchor"). We pick the **earliest
`approved_at` among the items in this subject**. Why earliest? So that
re-approving a new item doesn't reset the whole rotation and yank a
student out of mid-Worksheet-B.

### What if `start_time` / `end_time` are set?

Before doing any of the above, we filter out items where `now` is outside
their window. So if Worksheet B has `start_time = 10:00 AM` and it's
currently 9:43, B simply isn't in the list — the loop becomes A → C → A →
C and the math runs on the remaining items.

### Why is this brilliant (and what makes it pure)?

**There is no background timer. No cron job. No state.** Every time a
student hits the endpoint, we compute the answer from scratch using:
- the current wall clock,
- the current rows in the database.

That means:
- The server can crash and restart — students see the same item.
- We can run 10 server replicas — they all agree on what's live.
- The cache TTL can be anything — staleness just means students see the
  *previous* item for up to N seconds.

This logic lives in **one function**: `pickActive(items, now)` in
`src/services/scheduling.js`. Look at it; it's about 20 lines. That tiny
function is the entire reason this assignment exists.

---

## 8. What does `services/scheduling.js` do? (in plain English)

It answers four questions:

1. **"Does this subject have a slot row yet?"** → `ensureSlot(subject)`.
   First time anyone uploads with `subject="history"`, it auto-creates the
   slot.
2. **"Where in the rotation does this content go?"** →
   `upsertSchedule(...)`. Adds (or updates) the schedule row. New items go
   at the end.
3. **"Forget about this content."** → `removeSchedule(contentId)`. Called
   when content is rejected or deleted.
4. **"What is live RIGHT NOW for teacher X?"** →
   `activeContentForTeacher(teacherId, now)`. This is the question the
   public endpoint asks. Internally it:
   - pulls all approved content for that teacher,
   - filters out items outside their time window,
   - groups by subject,
   - runs `pickActive` on each subject,
   - returns the result.

That's the whole file.

---

## 9. What does `services/analytics.js` do?

Three counters, that's all:

1. **`subjectAnalytics({ since })`** — counts how many `content_views`
   rows exist per subject. Returns:
   ```js
   [
     { subject: 'maths',   views: 412 },
     { subject: 'science', views: 187 },
   ]
   ```
   Used to answer "which subject is most active?"

2. **`contentUsage({ teacherId, subject, limit })`** — sorts the `content`
   table by `view_count` and returns the top N. Tells you which exact
   worksheets students looked at the most.

3. **`teacherActivity()`** — for each teacher, counts how many of their
   uploads are pending / approved / rejected:
   ```js
   [
     { teacherId: 'u2', name: 'Mrs. Sharma', total: 12, approved: 9, pending: 1, rejected: 2 },
     { teacherId: 'u3', name: 'Mr. Iyer',    total: 4,  approved: 4, pending: 0, rejected: 0 },
   ]
   ```

These power the bonus "subject-wise analytics" requirement. Only the
principal can see them.

---

## 10. What does `controllers/publicLive.js` do?

This is the controller behind `GET /content/live/:teacherId` — the
**student-facing URL**. It's the only public endpoint in the whole API.

Step by step, when a student opens the URL:

1. **Build a cache key** like `live:u2:all` or `live:u2:maths`.
2. **Check Redis.** If the answer was computed in the last 10 seconds,
   reuse it (sets header `X-Cache: HIT`).
3. **If cache miss:**
   - Look up the teacher (`findTeacher`). If not found → return the empty
     "No content available" response. (Spec says: don't error, just say
     nothing's live.)
   - Otherwise call `activeContentForTeacher(...)` (the rotation engine).
   - Build a clean JSON response.
   - Save the response to Redis for next time.
4. **Fire-and-forget analytics:** in the background, increment the
   `view_count` on the active content row and insert a `content_views`
   row. The student doesn't wait for these — their response was already
   sent.

A typical response looks like:

```json
{
  "teacherId": "u2",
  "generatedAt": "2026-04-26T09:07:30Z",
  "subjects": [
    {
      "subject": "maths",
      "active": {
        "id": "c2",
        "title": "Worksheet B",
        "fileUrl": "https://.../b.jpg",
        "subject": "maths",
        ...
      },
      "rotation": { "index": 1, "total": 3, "currentDurationMinutes": 5, "loopTotalMinutes": 15 }
    },
    {
      "subject": "science",
      "active": { "id": "c5", "title": "Notice X", ... },
      "rotation": { "index": 0, "total": 1, "currentDurationMinutes": 5, "loopTotalMinutes": 5 }
    }
  ],
  "message": null
}
```

If nothing is live (e.g. all worksheets are still pending, or it's outside
every time window), the response is:

```json
{
  "teacherId": "u2",
  "generatedAt": "...",
  "subjects": [],
  "message": "No content available"
}
```

This is exactly the shape the spec requires.

---

## 11. End-to-end story (one full happy path)

Let me walk you through one complete flow with the example characters:

1. **Mr. Verma registers** as `principal` →
   `POST /api/auth/register` → `users` row created with `role='principal'`.

2. **Mrs. Sharma registers** as `teacher` →
   `users` row with `role='teacher'`.

3. **Mrs. Sharma logs in** →
   `POST /api/auth/login` → server compares bcrypt hash → returns a JWT
   token like `eyJhbGciOi…`. She'll send this in the `Authorization`
   header for every request.

4. **Mrs. Sharma uploads Worksheet A** →
   `POST /api/content/upload` (multipart, file=worksheet-a.jpg,
   subject=maths, rotationMinutes=5). The server:
   - Verifies her JWT (auth middleware).
   - Verifies she's a teacher (RBAC middleware).
   - Verifies the file is jpg/png/gif under 10MB (multer + filter).
   - Saves the file to `./uploads/...jpg`.
   - Inserts a row in `content` with `status='pending'`.
   - Auto-creates a `content_slots` row for `subject='maths'` if missing.

5. She uploads Worksheet B and C the same way → 3 pending rows in
   `content`.

6. **Mr. Verma logs in** as principal, hits
   `GET /api/content/pending` → sees 3 items.

7. **Mr. Verma approves Worksheet A** →
   `POST /api/content/c1/approve`. The server:
   - Flips `content.status` to `approved`, stamps `approved_by` and
     `approved_at`.
   - Inserts a `content_schedule` row binding c1 to slot s1 at
     `rotation_order=0`.

8. He approves B and C → schedule rows at order 1 and 2.

9. **A student opens** `GET /content/live/u2` (Mrs. Sharma's id).
   - Cache miss → look up teacher → run rotation engine → returns
     "Worksheet A is live, position 0 of 3, 5 minutes per item."
   - Server caches the answer for 10 seconds.
   - In the background, `view_count` on c1 goes from 0 to 1 and a
     `content_views` row is logged.

10. **Five minutes later**, the student refreshes. Same URL, same logic,
    but now `(now - anchor) % 15 = 5`, which lands inside Worksheet B's
    window → response now says B is live.

11. **Mr. Verma rejects Algebra Q** with reason "Image is blurry" →
    `POST /api/content/c4/reject` → status flips to `rejected`,
    `rejection_reason` is filled, schedule binding for c4 (if any) is
    deleted.

12. **Mr. Verma checks analytics** →
    `GET /api/analytics/subjects` → returns
    `[{ subject: 'maths', views: 47 }, { subject: 'science', views: 12 }]`.

That's the entire system, end to end.

---

## 12. Mental model in 10 words

> **Tables hold facts. Services compute answers. Controllers shape HTTP.**

Everything else is plumbing.
