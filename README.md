# api-contract-checker
Monitors your APIs on a schedule and alerts you when a response breaks its contract: a missing field, a changed type, a wrong status or a slow reply. No test code needed.

## Getting started

Install Node.js 22 or newer and Docker with Compose, then run from the repository root:

```powershell
npm install
Copy-Item .env.example .env # Only if .env does not already exist
docker compose up -d postgres
npm test
```

For pure logic tests in `packages/core` and `packages/shared`, PostgreSQL is not required:

```powershell
npm run test:unit
```

`npm test` runs the complete test suite and requires the PostgreSQL test database described below.

Configure `DATABASE_URL` and `DATABASE_URL_TEST` in `.env`. The test URL must point to a separate PostgreSQL database whose name ends in `_test`. Tests apply migrations once before the suite and delete data in the test database; never use a database containing data you need. The PostgreSQL user must be able to create the test database or it must already exist, and the user must be able to apply migrations. If setup fails, check that PostgreSQL is running and the test URL and permissions are correct.

## Known limits

Inferred contracts check only that a field named `__proto__` is present and accept any type or nested content.
In hand-written contracts, Ajv does not enforce a type declared for `__proto__` under `properties`.
