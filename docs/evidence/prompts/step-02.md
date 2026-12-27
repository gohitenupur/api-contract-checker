Read docs/plan.md, section "Data model". Create prisma/schema.prisma with
all nine tables, their columns, enums, foreign keys with cascade deletes,
and every index and unique constraint listed there, including the partial
unique index for one open incident per monitor (use a raw SQL migration
if Prisma cannot express it). Generate the first migration. Add a seed
script that creates one demo user, one project and no monitors.
Add a test that connects, runs the seed and counts rows.