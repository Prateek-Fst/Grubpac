# Codebase Walkthrough

A file-by-file explanation of what the Content Broadcasting backend is, what
each file does, and how the pieces fit together.

---

## 1. What we built (the big picture)

A **Content Broadcasting Backend** — a Node.js + Express + Supabase
(Postgres) API where:

- **Teachers** upload subject-based content (jpg/png/gif images: question
  papers, announcements, etc.) with optional time windows and per-content
  rotation durations.
- **Principals** review the queue and approve or reject each item (with a
  mandatory rejection reason).
- **Students** hit a public, unauthenticated endpoint
  `GET /content/live/:teacherId` and receive the *currently active* content
  for that teacher, with each subject (maths, science, …) running its own
  continuous rotation loop.

The system enforces **JWT auth + role-based access control**, validates
uploads (type + size), persists to Supabase, optionally caches the public hot
path in **Redis**, **rate-limits** abusive callers, supports **S3** as an
alternative storage backend, and exposes **Swagger docs** at `/docs`.

The dependency direction is one-way:

```
routes → controllers → services → models → utils/db
```

Controllers never import models directly; services never import the request
object. Each layer is testable in isolation.

---

## 2. Directory layout

```
backend/
├── architecture-notes.txt          # required design write-up
├── README.md                       # setup, env, API table, deploy
├── CODEBASE_WALKTHROUGH.md         # ← this file
├── package.json
├── .env.example
├── .gitignore
├── db/
│   ├── schema.sql                  # Postgres / Supabase DDL (idempotent)
│   └── seed.js                     # creates principal + 2 teachers
├── postman/
│   └── ContentBroadcasting.postman_collection.json
├── uploads/                        # default local storage target
└── src/
    ├── index.js                    # Express bootstrap
    ├── controllers/                # request/response adapters (thin)
    ├── routes/                     # Express routers + Swagger annotations
    ├── services/                   # business logic
    ├── models/                     # DAO helpers + table/column metadata
    ├── middlewares/                # auth, RBAC, multer, rate-limit
    ├── utils/                      # config, db, redis, storage, errors
    └── docs/swagger.js             # OpenAPI spec generator
```

---

## 3. Top-level files

### `package.json`
Declares the project as ESM (`"type": "module"`), pins all runtime deps
(Express 4, `@supabase/supabase-js`, `bcryptjs`, `jsonwebtoken`, Multer 2.x,
`ioredis`, `express-rate-limit`, AWS SDK v3 for S3, `swagger-jsdoc` +
`swagger-ui-express`, `uuid`), and provides three scripts: `start`, `dev`
(with `--watch`), and `syntax-check`.

### `.env.example`
Template for the runtime environment, grouped by concern: server, Supabase,
JWT, uploads (driver/dir/size cap), AWS S3, Redis, rate-limit knobs. The user
copies this to `.env` and fills in real values.

### `.gitignore`
Excludes `node_modules`, every `.env*` file, all uploaded files except the
`.gitkeep`, log files, OS junk.

### `architecture-notes.txt`
The assignment's required design write-up. Nine sections covering: auth/RBAC
flow, subject-based design, upload handling, approval workflow, the rotation
algorithm in detail, DB design rationale, folder structure, middleware usage,
and scalability strategy.

### `README.md`
Setup steps, env-var reference, folder structure, role flows, the full API
table, edge-case behaviour, bonus-feature notes, deployment guide, curl
snippets, and a list of assumptions.

### `uploads/.gitkeep`
Empty placeholder so the local-storage directory exists in git but its
contents stay ignored.

---

## 4. `db/`

### `db/schema.sql`
Idempotent Postgres schema (every statement uses `if not exists`). Creates
the `pgcrypto` extension, then five tables:

| Table              | Purpose |
| ------------------ | ------- |
| `users`            | Principal / teacher accounts. Holds bcrypt hash + role. |
| `content`          | One row per uploaded item; status, time window, rotation, view count, file URL. |
| `content_slots`    | One row per subject; created lazily the first time a subject is encountered. Anchors the rotation namespace. |
| `content_schedule` | Binds a content row into a subject's rotation (rotation_order + duration). Removed on rejection/deletion. |
| `content_views`    | Analytics ledger — every public hit logs one row. |

Adds indexes for the actual query shapes (status, subject, uploaded_by,
`(start_time, end_time)`, `(slot_id, rotation_order)`). RLS is **disabled**
because the Express server is the trust boundary; clients never reach
Supabase directly. Pasted into the Supabase SQL editor once.

### `db/seed.js`
Standalone Node script. Connects to Supabase using `.env` credentials,
bcrypt-hashes the password `"Password1!"`, and idempotently inserts one
principal (`principal@school.test`) plus two teachers (Maths, Science). Run
once after applying the schema:

```bash
node db/seed.js
```

---

## 5. `src/index.js` (entry point)

Boots the Express app. In order:

1. Loads `.env`, builds the `config` object.
2. Creates the app, enables `cors()`, `express.json({ limit: '1mb' })`, and
   `trust proxy` so rate-limiting sees real client IPs behind a load
   balancer.
3. Serves locally-stored uploads at `/uploads/*` via `express.static`.
4. Adds operational endpoints: `GET /` (banner), `GET /health` (uptime +
   redis/upload status), `GET /docs` (Swagger UI),
   `GET /openapi.json` (raw spec).
5. Mounts the protected API surface under
   `/api/auth`, `/api/users`, `/api/content`, `/api/analytics`.
6. Mounts the **public** student-facing surface under
   `/content/live/:teacherId`.
7. Adds a 404 handler and the central `errorHandler` last.
8. Calls `pingDB()` to verify Supabase is reachable, then `app.listen()`.

---

## 6. `src/utils/` — primitives

### `config.js`
Single source of truth for environment-derived configuration. Calls
`dotenv/config`, parses numeric values via a `num()` helper with defaults,
exposes everything as a frozen `config` object (server, supabase, jwt,
upload, s3, redis, rateLimit). Also exports `ALLOWED_MIME_TYPES` and
`ALLOWED_EXTENSIONS` sets used by the upload validator.

### `db.js`
Constructs the Supabase JS client (uses the service-role key when present,
falls back to anon). Exits the process at startup if the URL/key are
missing. `pingDB()` does a one-row probe against `users` to confirm both
connectivity *and* that the schema was applied. Also exports:
- `toCamel()` — snake_case → camelCase mapper for outgoing JSON.
- `toSnake()` — camelCase → snake_case for incoming writes.

### `errors.js`
Tiny typed-error toolkit. `HttpError` carries a status + optional details.
Helpers (`badRequest`, `unauthorized`, `forbidden`, `notFound`, `conflict`)
return typed errors. `errorHandler` is the terminal Express middleware that
converts Multer's `LIMIT_FILE_SIZE` into a 413, `HttpError` instances into
clean JSON, and everything else into a generic 500 (after logging).
`asyncHandler(fn)` wraps async route handlers so thrown errors flow through
to `errorHandler` instead of crashing the process.

### `redis.js`
Optional Redis adapter using `ioredis`. If `REDIS_URL` is empty the entire
module becomes a no-op — the rest of the app stays unaware. Exposes
`cacheGet`, `cacheSet`, `cacheDel(prefix)` (uses SCAN to invalidate by
prefix), and `redisEnabled()`. Every operation swallows errors so a flaky
cache never breaks a request.

### `storage.js`
Pluggable upload sink. Reads `UPLOAD_DRIVER` and either:

- `local`: writes the buffer to `./uploads/<timestamp>-<uuid>.ext` and
  returns a `/uploads/...` public URL, **or**
- `s3`: lazily constructs an `@aws-sdk/client-s3` client, uploads via
  `PutObjectCommand`, returns the public S3 URL.

Returns a uniform `{ filePath, fileUrl }` shape so the DB row schema doesn't
care which backend was used. Auto-creates the local directory on import.

---

## 7. `src/middlewares/`

### `auth.js`
- `signToken(user)` — issues a JWT containing `{ sub, role, email, name }`
  with the configured TTL.
- `requireAuth(req, _res, next)` — verifies the `Authorization: Bearer …`
  header, attaches `req.user`, or rejects with `unauthorized()`.
- `requireRole(...roles)` — curried RBAC guard; rejects with `forbidden()`
  if `req.user.role` isn't in the allow-list.

### `upload.js`
Multer instance with `memoryStorage()` so the buffer can be routed to local
disk **or** S3 without writing twice. The `fileFilter` enforces a strict
allow-list (jpg/png/gif by **both** MIME type and extension).
`limits.fileSize` enforces `MAX_FILE_SIZE_MB`. Exports
`uploadSingle = multer(...).single('file')` so routes can drop it inline.

### `rateLimit.js`
`express-rate-limit` instance keyed on `${ip}:${teacherId}` so one abusive
client can't drown out other teachers' broadcasts. Returns a clean JSON
error on 429.

---

## 8. `src/models/` — data layer

The `models/` folder is the only place that talks to Supabase directly.
Swapping Supabase for raw `pg`, `mysql2`, or Prisma in the future would
touch only this folder.

### `models/schema.js`
Single source of truth for table names (`TABLES`), valid roles (`ROLES`),
valid statuses (`STATUSES`), plus `ROLE_VALUES` / `STATUS_VALUES` arrays.
All frozen. Prevents typo bugs like `'aproved'` shipping to production.

### `models/User.js`
DAO for the `users` table. Documents the row shape via JSDoc, exports
`COLUMNS`, and provides:
- `findByEmail(email)` — for login.
- `findById(id, { withHash })` — public columns by default; opt-in to the
  password hash for the auth path.
- `create({ name, email, password_hash, role })`.
- `listByRole(role)` — used by `/api/users/teachers`.

### `models/Content.js`
DAO for the `content` table. Provides:
- `insert(row)` — creates a new pending content row.
- `findById(id, { join })` — `join: true` pulls the uploader for the
  detail/list views.
- `update(id, patch)` — used by approve / reject flows.
- `remove(id)` — deletion (cascades to schedule + views).
- `list({ status, subject, teacherId, ownerOnly, page, pageSize })` —
  paginated, filtered list with `count: 'exact'` for `total`/`totalPages`.
- `approvedForTeacher(teacherId)` — the heavy query the rotation engine
  uses; fetches every approved row for one teacher with a joined schedule
  array.
- `bumpViewCount(id)` — fire-and-forget increment.

### `models/ContentSlot.js`
DAO for the `content_slots` table. One row per subject, created lazily.
Provides `findBySubject`, `insert(subject)`, `listAll`. Includes a tiny
race-tolerance pattern: if two requests insert the same subject at the same
time we re-read instead of throwing.

### `models/ContentSchedule.js`
DAO for the `content_schedule` table. Provides:
- `findBinding(contentId, slotId)` — idempotency check.
- `maxRotationOrder(slotId)` — to pick the next free slot in the loop.
- `insert(...)`, `updateDuration(...)`, `deleteForContent(...)` — schedule
  mutations.
- `listForSlot(slotId)` — joins back to `content` for the schedule view.

### `models/ContentView.js`
DAO for the analytics ledger. Provides `insert(...)` (called by the public
endpoint after every hit) and `listSince(sinceIso)` (used by the analytics
service to compute most-viewed subjects).

### `models/index.js`
Barrel export. Re-exports the schema constants and every DAO under a
namespace alias (`UserModel`, `ContentModel`, `SlotModel`, `ScheduleModel`,
`ViewModel`) so services have a single import.

---

## 9. `src/services/` — business logic

Services orchestrate models, enforce business invariants, and produce
`toCamel`-shaped objects for controllers. They never import `req`/`res`.

### `services/users.js`
- `registerUser({ name, email, password, role })` — validates input, checks
  email uniqueness, bcrypt-hashes the password (cost 10), inserts the row.
- `authenticate({ email, password })` — fetches by email, runs
  `bcrypt.compare`, returns the public user row (never the hash).
- `getUserById(id)` — admin lookup.
- `listTeachers()` — drives the teacher directory.

`publicUser()` is a small helper that strips `password_hash` before any
shape ever leaves the module.

### `services/content.js`
- `createContent(...)` — validates title/subject/file, parses ISO times
  (rejects `endTime <= startTime`), validates `rotationMinutes`, hands the
  buffer to `saveUpload`, inserts the row at status `pending`, ensures the
  subject slot exists, invalidates the per-teacher cache.
- `listContent({ requester, … })` — clamps pagination (`page ≥ 1`,
  `pageSize ≤ 100`), enforces "teacher only sees own", calls
  `ContentModel.list`, returns `{ items, page, pageSize, total, totalPages }`.
- `getContent(id)` — single row + uploader join.
- `approveContent({ id, principal, rotationMinutes })` — flips status to
  `approved`, stamps `approved_by` / `approved_at`, optionally overrides
  rotation, then **upserts a schedule binding** so the rotation engine
  starts emitting it immediately.
- `rejectContent({ id, principal, reason })` — requires non-empty reason,
  flips status, **removes the schedule binding** so the rotation forgets
  about it instantly.
- `deleteContent({ id, requester })` — owner-or-principal check, deletes
  via cascade, invalidates cache.
- `incrementViewCount(id)` / `logView(...)` — analytics writes called from
  the public path.

### `services/scheduling.js`
**The heart of the assignment.** Pure-function rotation engine:

- `ensureSlot(subject)` — idempotent get-or-create on `content_slots`.
- `upsertSchedule({ contentId, slotId, durationMinutes })` — idempotent;
  finds the current max `rotation_order` to append at the end.
- `removeSchedule(contentId)` — clears the binding.
- `listScheduleForSubject(subject)` — exposes the rotation order via the
  `/api/content/schedule/:subject` endpoint.
- `eligibleByTeacher(teacherId, now)` — pulls every approved row for the
  teacher, filters out those outside `[start_time, end_time]`, groups by
  subject, sorts each group by `rotation_order` then `created_at`.
- `pickActive(items, now)` — given the sorted items and the current time,
  computes:
    - `durations[]` — per-item minute counts (default 5).
    - `totalMin = sum(durations)` — the loop length.
    - `anchor = min(approved_at)` — the deterministic loop origin.
    - `positionMin = (now - anchor) % totalMin` — where in the loop we are.
    - Walks `durations` cumulatively to find the active index.
- `activeContentForTeacher(teacherId, now)` — runs the above for every
  subject; returns an array of `{ subject, active, rotation }`.
- `activeContentForTeacherSubject(...)` — single-subject filter wrapper.
- `findTeacher(teacherId)` — non-throwing teacher lookup. Returns `null`
  for any failure (invalid uuid, missing row, wrong role) so the public
  endpoint can collapse all "nothing live" cases into the same empty
  response per spec.

The engine has **no background timers** — the active item is a pure
function of database state plus the current wall clock, so it always
returns the correct value regardless of restarts, replicas, or cache state.

### `services/analytics.js`
- `subjectAnalytics({ since })` — counts views per subject (optionally
  filtered to "since this timestamp"), returns sorted descending.
- `contentUsage({ teacherId, subject, limit })` — top-N content rows by
  `view_count`, with optional teacher/subject filters.
- `teacherActivity()` — per-teacher totals (uploads / approved / pending /
  rejected).

---

## 10. `src/controllers/` — thin adapters

Controllers do **only** request/response shaping. They unpack `req`,
delegate to a service, and write JSON. No DB access, no business rules.

### `controllers/auth.js`
`register`, `login`, `me` — call `users` service, sign a JWT with
`signToken()`, return `{ user, token }`.

### `controllers/users.js`
`teachers` (list), `show` (lookup by id).

### `controllers/content.js`
`upload`, `list`, `pendingForPrincipal`, `detail` (with teacher-owns-own
check), `approve`, `reject`, `destroy`, `slots`, `scheduleForSubject`.

### `controllers/publicLive.js`
The public broadcasting controller. On every request:
1. Builds a cache key `live:<teacherId>:<subject|all>` and tries Redis;
   serves on hit (with `X-Cache: HIT`).
2. Calls `findTeacher(...)`. If null → returns the empty
   `"No content available"` payload (spec edge-case philosophy).
3. Otherwise calls the rotation engine, builds the response, caches it for
   `LIVE_CACHE_TTL_SECONDS`, returns it.
4. Fires-and-forgets a view-count increment + `content_views` row insert
   for analytics — the public response never blocks on these writes.

### `controllers/analytics.js`
`subjects`, `usage`, `teachers` — thin wrappers over the analytics service.

---

## 11. `src/routes/` — declarative wiring

Each router file mounts its endpoints, attaches the right middlewares
(`requireAuth`, `requireRole`, `uploadSingle`, `publicLiveLimiter`,
`asyncHandler`), and carries Swagger JSDoc annotations that
`swagger-jsdoc` parses into the OpenAPI spec.

| File | Mount | Endpoints |
| ---- | ----- | --------- |
| `routes/auth.js` | `/api/auth` | `POST /register`, `POST /login`, `GET /me` |
| `routes/users.js` | `/api/users` | `GET /teachers`, `GET /:id` (principal) |
| `routes/content.js` | `/api/content` | `POST /upload` (teacher, multipart), `GET /`, `GET /pending` (principal), `GET /slots`, `GET /schedule/:subject`, `GET /:id`, `POST /:id/approve` (principal), `POST /:id/reject` (principal), `DELETE /:id` |
| `routes/publicLive.js` | `/content` | `GET /live/:teacherId` (rate-limited, no auth) |
| `routes/analytics.js` | `/api/analytics` | `GET /subjects`, `GET /usage`, `GET /teachers` (all principal-only) |

---

## 12. `src/docs/swagger.js`
Builds the OpenAPI 3.0.3 spec. Defines:
- `info` block (title, version, description).
- `servers[]` — the configured `PUBLIC_BASE_URL`.
- `components.securitySchemes.bearerAuth` — JWT bearer format.
- `components.schemas.User` and `components.schemas.Content` — reusable
  body schemas.
- Default `security: [{ bearerAuth: [] }]`.
- Tells `swagger-jsdoc` to read `./src/routes/*.js` for path-level
  annotations.

The result is exposed at `/docs` (Swagger UI) and `/openapi.json` (raw).

---

## 13. `postman/ContentBroadcasting.postman_collection.json`
Importable Postman collection. Pre-defined collection variables (`baseUrl`,
`principalEmail`, `principalPassword`, `teacherEmail`, `teacherPassword`),
and the `Login Principal` / `Login Teacher` requests carry test scripts
that auto-extract the JWT into `principalToken` / `teacherToken` so every
subsequent request is authenticated. Walks through the entire happy path:
register → login → upload → approve → public live → analytics.

---

## 14. How a single request flows end-to-end

Take `GET /content/live/:teacherId` as the canonical example:

1. Express receives the HTTP request.
2. The `cors()` middleware accepts it; JSON body parser is a no-op for
   GETs.
3. `publicLiveLimiter` checks `${ip}:${teacherId}` against the rate-limit
   bucket; rejects with 429 if exceeded.
4. `asyncHandler(ctrl.liveForTeacher)` runs.
5. The controller computes the cache key, checks Redis (`utils/redis.js`).
6. Cache miss → calls `findTeacher` (services/scheduling →
   models/User.findById). If teacher not found, returns the empty payload.
7. Calls `activeContentForTeacher` (services/scheduling):
   - `ContentModel.approvedForTeacher(teacherId)` runs the join query.
   - Filters by `[start_time, end_time]`.
   - Groups by subject.
   - `pickActive(items, now)` picks one per subject using the rotation
     algorithm.
8. Builds the response, writes it to Redis with the configured TTL, sets
   `X-Cache: MISS`, returns JSON.
9. Fires `incrementViewCount` + `logView` in the background; both swallow
   errors.
10. Any thrown error along the way bubbles to `errorHandler`, which emits
    a clean JSON error.

For an authenticated request (e.g. `POST /api/content/upload`):

1. `requireAuth` strips the bearer token, verifies with `JWT_SECRET`,
   attaches `req.user`.
2. `requireRole('teacher')` checks the role.
3. `uploadSingle` parses the multipart body, applies the file filter and
   size limit.
4. `ctrl.upload` calls `services/content.createContent` which validates
   fields, calls `utils/storage.saveUpload`, inserts via `ContentModel`,
   ensures the subject slot, invalidates the cache.

---

## 15. Quick-reference: where to look for X

| If you want to change… | Open this file |
| ---------------------- | -------------- |
| The rotation algorithm | `src/services/scheduling.js` (the `pickActive` function) |
| What MIME types are allowed | `src/utils/config.js` (`ALLOWED_MIME_TYPES`) |
| The max upload size | `MAX_FILE_SIZE_MB` in `.env` |
| Switch from local disk to S3 | Set `UPLOAD_DRIVER=s3` + AWS vars in `.env` |
| Add a new subject slot manually | Just upload with that subject; the slot is auto-created |
| The cache TTL on the public path | `LIVE_CACHE_TTL_SECONDS` in `.env` |
| Public rate limit | `PUBLIC_RATE_LIMIT_*` in `.env` |
| Add a new role | `src/models/schema.js` (`ROLES`) + grant logic in routes |
| Add a new analytics dimension | `src/services/analytics.js` |
| Add a new endpoint | New handler in `controllers/`, mount in `routes/`, add Swagger JSDoc |
| Swap Supabase for raw Postgres | Rewrite `src/utils/db.js` + `src/models/*.js` only |

---

## 16. TL;DR

- **Routes** declare URLs and Swagger.
- **Controllers** unpack the request and call a service.
- **Services** enforce business rules and call models.
- **Models** are the only code that talks to Supabase.
- **Utils** are the primitives (config, db client, errors, cache, storage).
- **Middlewares** apply cross-cutting concerns (auth, RBAC, multer, rate
  limit).
- **The rotation engine in `services/scheduling.js` is the most important
  file** — everything else is plumbing around it.
