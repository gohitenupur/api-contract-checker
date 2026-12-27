Read docs/plan.md, section "Data model". Create prisma/schema.prisma with
all nine tables, their columns, enums, foreign keys with cascade deletes,
and every index and unique constraint listed there, including the partial
unique index for one open incident per monitor (use a raw SQL migration
if Prisma cannot express it). Generate the first migration. Add a seed
script that creates one demo user, one project and no monitors.
Add a test that connects, runs the seed and counts rows.

## Follow-ups

### Follow-up 1

Approved with these changes:

1. Create a new workspace packages/db that owns the Prisma schema access:
   it exports a single PrismaClient instance and the generated types.
   apps/api and apps/worker will depend on it. packages/shared and
   apps/web must never import it. Put the seed test in packages/db.
2. Tests must use a separate database. Add DATABASE_URL_TEST to
   .env.example (same server, database name ending in _test). The test
   setup applies migrations to it before running. Never run tests against
   DATABASE_URL.
3. Generate the migration with prisma migrate dev and keep Prisma's
   timestamped folder name. Add the partial unique index (one open
   incident per monitor) as raw SQL in that migration.
4. monitors.active_contract_id is nullable with ON DELETE SET NULL,
   because monitors and contracts reference each other.
5. Database tables and columns are snake_case via @map and @@map;
   model fields are camelCase. Use uuid primary keys, timestamptz for
   all timestamps, jsonb for JSON, bytea for the encrypted columns.
6. The seed reads the demo password from SEED_DEMO_PASSWORD; add it to
   .env.example with a placeholder. Hash it with Argon2id.

After building, show me the generated migration SQL, then run lint,
typecheck and test.  if needed according to it update step-02.md

### Follow-up 2

Review fixes for the schema. Because this migration has not been merged
or deployed, regenerate the single init migration instead of adding a
second one (reset the dev and test databases).

1. incidents.first_result_id becomes nullable with ON DELETE SET NULL.
   Reason: the retention job deletes check_results after 30 days and
   must not cascade-delete incidents. Keep it unique.
2. refresh_tokens: add a unique index on token_hash and an index on
   user_id.
3. check_results: remove the (monitor_id, scheduled_at DESC) index and
   keep only the unique (monitor_id, scheduled_at).
4. Remove the redundant indexes projects(user_id),
   contracts(monitor_id) and incidents(monitor_id); each is the prefix
   of another index on the same table.
5. Primary keys default in the database:
   @default(dbgenerated("gen_random_uuid()")) on every id.
6. Add a test: create a monitor, a check result and an incident that
   points to it, delete the check result, and assert the incident still
   exists with first_result_id null.

Show me the new migration SQL, then run lint, typecheck and test.
