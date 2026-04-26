# Content Broadcasting System – Backend

A Node.js + Express + Supabase (Postgres) backend for the **Content Broadcasting** assignment.

Teachers upload subject-based content (jpg/png/gif), the principal approves or rejects it, and students fetch the currently-live content for any teacher through a public endpoint that respects per-content scheduling and rotation.

> All required features from the spec are implemented, plus every bonus feature: **Redis caching, public rate-limiting, S3 upload driver, subject-wise analytics, and pagination/filters**.

---

## 1. Tech stack

| Layer            | Choice                                      |
| ---------------- | ------------------------------------------- |
| Runtime          | Node.js 18+ (ES modules)                    |
| HTTP framework   | Express 4                                   |
| Database         | Postgres via Supabase (`@supabase/supabase-js`) |
| Auth             | JWT (`jsonwebtoken`) + bcrypt (`bcryptjs`)  |
| Uploads          | Multer (memory) → local disk **or** S3      |
| Caching          | Redis (`ioredis`, optional, graceful fallback) |
| Rate limiting    | `express-rate-limit`                         |
| API docs         | Swagger / OpenAPI 3 via `swagger-jsdoc` + `swagger-ui-express` |

---

## 2. Quick start (local)

```bash
cd backend
cp .env.example .env
# Fill in SUPABASE_URL, SUPABASE_ANON_KEY, JWT_SECRET (others are optional)

npm install

# 1) Apply the schema – open Supabase → SQL Editor → paste db/schema.sql → Run
# 2) Seed users (principal + 2 teachers, password "Password1!")
node db/seed.js

# 3) Start the server
npm run dev
```

Then open:

- API docs (Swagger UI): <http://localhost:4000/docs>
- OpenAPI spec JSON:     <http://localhost:4000/openapi.json>
- Health check:          <http://localhost:4000/health>

---

## 3. Environment variables

See [`.env.example`](./.env.example) for the full list. The most important ones:

| Var | Purpose | Default |
| --- | --- | --- |
| `PORT` | HTTP port | `4000` |
| `SUPABASE_URL` / `SUPABASE_ANON_KEY` | Database connection | required |
| `JWT_SECRET` | JWT signing key | required in prod |
| `JWT_EXPIRES_IN` | Token lifetime | `7d` |
| `UPLOAD_DRIVER` | `local` or `s3` | `local` |
| `MAX_FILE_SIZE_MB` | Upload size cap | `10` |
| `REDIS_URL` | Enables `/content/live` caching when set | empty |
| `LIVE_CACHE_TTL_SECONDS` | Cache TTL for the public endpoint | `10` |
| `PUBLIC_RATE_LIMIT_WINDOW_MS` / `PUBLIC_RATE_LIMIT_MAX` | Rate-limit window/max | `60000` / `120` |

S3 vars (`AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `S3_BUCKET`, `S3_PUBLIC_URL_BASE`) are only required when `UPLOAD_DRIVER=s3`.

---

## 4. Folder structure

```
backend/
├── architecture-notes.txt        # required design write-up
├── db/
│   ├── schema.sql                # idempotent Postgres schema
│   └── seed.js                   # node script that inserts seed users
├── postman/
│   └── ContentBroadcasting.postman_collection.json
├── src/
│   ├── index.js                  # Express bootstrap
│   ├── controllers/              # request/response adapters (thin)
│   ├── routes/                   # Express routers + Swagger annotations
│   ├── services/                 # business logic; orchestrates models
│   ├── models/                   # table names, row typedefs, DAO helpers
│   ├── middlewares/              # auth, RBAC, upload, rate-limit
│   ├── utils/                    # config, db, redis, storage, errors
│   └── docs/swagger.js           # OpenAPI spec generator
└── uploads/                      # default local storage target
```

---

## 5. Roles & flows

### Teacher
1. `POST /api/auth/register` (or use a pre-seeded teacher) → `POST /api/auth/login`
2. `POST /api/content/upload` (multipart) with `title`, `subject`, optional `description`, `startTime`, `endTime`, `rotationMinutes` and the file field `file`.
3. `GET /api/content` to view the status of own uploads (`pending` / `approved` / `rejected` + `rejectionReason`).

### Principal
1. Login as principal.
2. `GET /api/content/pending` – review queue.
3. `POST /api/content/:id/approve` (optional `rotationMinutes` override) or `POST /api/content/:id/reject` (with `reason`).
4. Approved content immediately joins its subject rotation for the teacher.

### Public / Students
1. `GET /content/live/:teacherId` – returns currently-live content per subject.
2. Optional `?subject=maths` to fetch only one subject.
3. Returns `{ "subjects": [], "message": "No content available" }` when nothing is live.

---

## 6. Content lifecycle

```
upload → pending → approved   ─► live within [startTime, endTime] window via rotation
                  ↘
                   rejected   (rejection_reason mandatory; never broadcast)
```

Even after approval, content is only displayed **inside** the teacher-defined `[startTime, endTime]` window. If both are null the item is broadcast as soon as it is approved (teachers can postpone by setting `startTime` in the future).

---

## 7. Scheduling / rotation logic

- Each subject (`maths`, `science`, …) has an independent rotation.
- For one subject, items rotate in `rotation_order` (or `created_at` as tie-break).
- Each item has its own `rotation_minutes` (default 5).
- The loop length L = Σ durations. The active item is picked by:
  ```
  active_index = position_in_loop( (now - anchor) mod L )
  ```
  where `anchor` is the earliest `approved_at` of the items in that subject.
- Loops continuously. Two clients hitting the endpoint at the same instant always see the same active item (deterministic).
- Items outside `[startTime, endTime]` are skipped on every request – no background job required.
- See `architecture-notes.txt` § 5 for the full design.

---

## 8. API reference

Full Swagger spec at `/docs` and `/openapi.json`. Summary:

### Auth
| Method | Path | Role | Description |
| --- | --- | --- | --- |
| POST | `/api/auth/register` | – | Register principal or teacher |
| POST | `/api/auth/login` | – | Login → JWT |
| GET  | `/api/auth/me` | any auth | Current user |

### Users
| Method | Path | Role | Description |
| --- | --- | --- | --- |
| GET  | `/api/users/teachers` | any auth | List teachers |
| GET  | `/api/users/:id`      | principal | Lookup by id |

### Content
| Method | Path | Role | Description |
| --- | --- | --- | --- |
| POST   | `/api/content/upload`           | teacher    | Multipart upload |
| GET    | `/api/content`                  | any auth   | Paginated list, filters |
| GET    | `/api/content/pending`          | principal  | Pending queue |
| GET    | `/api/content/slots`            | any auth   | All subject slots |
| GET    | `/api/content/schedule/:subject`| any auth   | Subject's rotation order |
| GET    | `/api/content/:id`              | any auth   | Detail (teacher: own only) |
| POST   | `/api/content/:id/approve`      | principal  | Approve (optional rotation override) |
| POST   | `/api/content/:id/reject`       | principal  | Reject (reason required) |
| DELETE | `/api/content/:id`              | owner / principal | Remove |

### Public broadcast
| Method | Path | Description |
| --- | --- | --- |
| GET | `/content/live/:teacherId` | Live content per subject (with `?subject=` filter) |

### Analytics (principal only)
| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/analytics/subjects` | Most-viewed subjects (optional `since=ISO`) |
| GET | `/api/analytics/usage`    | Top content by view count |
| GET | `/api/analytics/teachers` | Per-teacher upload/approval breakdown |

### Filters & pagination

`GET /api/content` accepts:

```
?status=pending|approved|rejected|uploaded
&subject=maths
&teacherId=<uuid>          (principal only)
&page=1
&pageSize=20               (max 100)
```

---

## 9. Edge cases (verified)

| Case | Response |
| --- | --- |
| No approved content for teacher | `{ "subjects": [], "message": "No content available" }` |
| Approved, but `now` outside `[startTime, endTime]` | Same as above (filtered out) |
| `?subject=foo` with nothing in that subject | Same as above |
| Invalid `teacherId` UUID | Same as above (spec prefers empty over error) |
| Upload not jpg/png/gif | `400 { "error": "Only JPG, PNG, GIF files are allowed" }` |
| Upload > 10MB (`MAX_FILE_SIZE_MB`) | `413 { "error": "File too large" }` |
| Teacher tries to approve | `403 { "error": "Requires role: principal" }` |
| Principal tries to upload | `403 { "error": "Requires role: teacher" }` |
| Reject without reason | `400 { "error": "rejection reason is required" }` |
| Re-approve already approved | `400 { "error": "Content is already approved" }` |
| Excessive public hits | `429 { "error": "Too many requests, please try again later." }` |

---

## 10. Bonus features

- **Redis caching** – set `REDIS_URL` and `/content/live/:teacherId` is cached for `LIVE_CACHE_TTL_SECONDS` (default 10s). Falls back gracefully when Redis is missing.
- **Rate limiting** – `express-rate-limit` with `${ip}:${teacherId}` keying.
- **S3 upload** – switch `UPLOAD_DRIVER=s3` and provide AWS creds + bucket. The same upload route works.
- **Subject-wise analytics** – `/api/analytics/subjects`, `/api/analytics/usage`, `/api/analytics/teachers`.
- **Pagination & filters** – on `GET /api/content`.

---

## 11. Postman collection

Import [`postman/ContentBroadcasting.postman_collection.json`](./postman/ContentBroadcasting.postman_collection.json). The login requests automatically save the JWT into collection variables (`teacherToken`, `principalToken`) so subsequent calls work immediately.

---

## 12. Deployment

- Any Node.js host works (Render, Railway, Fly.io, AWS, ECS, etc.).
- Set the env vars from `.env.example` in the host's dashboard.
- Provide either a real `REDIS_URL` (Upstash/Redis Cloud) or leave blank.
- Apply `db/schema.sql` once via the Supabase SQL editor.
- Run `node db/seed.js` once to provision the demo principal + teachers.
- `npm start` boots the server.

> Recommended for the assignment: **Render** (free web service) + **Supabase** (free Postgres) + **Upstash Redis** (free 10k req/day).

---

## 13. Assumptions / notes

- The spec lifecycle includes both `uploaded` and `pending`. Operationally these are the same thing in this implementation – uploads are inserted as `pending` so the principal sees them immediately. The `uploaded` value is still allowed by the schema check constraint for forward compatibility.
- "Subject" is a free-form lowercased string (not a fixed enum) so schools can add new subjects without a code change.
- An item with both `startTime` and `endTime` null is treated as broadcast-eligible the moment it is approved. Teachers who want to schedule for later set `startTime`.
- RLS is intentionally disabled on Supabase – the Express layer is the trust boundary, and the spec asks for server-enforced RBAC.
- `/content/live/:teacherId` is the only unauthenticated endpoint; it is rate-limited and cached.

---

## 14. Useful curl snippets

```bash
# Login as the seeded principal
curl -s -X POST http://localhost:4000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"principal@school.test","password":"Password1!"}'

# Upload a content item as a teacher
curl -s -X POST http://localhost:4000/api/content/upload \
  -H "Authorization: Bearer $TEACHER_TOKEN" \
  -F 'title=Algebra Worksheet 1' \
  -F 'subject=maths' \
  -F 'rotationMinutes=5' \
  -F 'file=@./worksheet.jpg'

# Approve as principal
curl -s -X POST http://localhost:4000/api/content/$CONTENT_ID/approve \
  -H "Authorization: Bearer $PRINCIPAL_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"rotationMinutes":5}'

# Public broadcast
curl -s http://localhost:4000/content/live/$TEACHER_ID | jq
curl -s "http://localhost:4000/content/live/$TEACHER_ID?subject=maths" | jq
```
