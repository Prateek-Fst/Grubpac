// Models layer.
//
// Why this folder exists:
//   - The assignment's suggested folder structure includes `models/`.
//   - We use Supabase (Postgres) as a managed DB; there is no traditional ORM
//     model class, but we still want a single place that:
//       (a) names every table and lists its columns,
//       (b) declares the canonical row shape (JSDoc typedefs) for editor
//           tooling and code review,
//       (c) exposes thin Data-Access-Object helpers that wrap supabase calls
//           so other code never spells the table name as a string.
//   - Services depend on these DAOs; controllers depend on services.
//
// If you swap Supabase for raw `pg`/`mysql2`/Prisma later, the entire
// migration touches only this folder.

export { TABLES, ROLES, STATUSES, ROLE_VALUES, STATUS_VALUES } from './schema.js';
export * as UserModel     from './User.js';
export * as ContentModel  from './Content.js';
export * as SlotModel     from './ContentSlot.js';
export * as ScheduleModel from './ContentSchedule.js';
export * as ViewModel     from './ContentView.js';
