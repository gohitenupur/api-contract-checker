# API Contract Checker: specification

This file is the specification for the project. Section names are referenced by prompts.

## Overview

API Contract Checker calls your APIs on a schedule and alerts you within minutes when a response breaks its contract: a missing field, a changed data type, a wrong status code or a slow response. It is built on Node.js, TypeScript, PostgreSQL, Redis and React.

**Problem.** Applications depend on many APIs, their own and third-party. When a field is renamed or dropped, nothing crashes. Screens show blank or wrong data until a customer complains. Small teams check this by hand, release after release.

**Users.**

- Backend and QA engineers in small teams and agencies who cannot justify a heavy testing platform
- Teams that depend on third-party APIs (payments, SMS, logistics) and need to know when a provider changes something

**One-line pitch.** Paste a URL, tick the fields you expect, and get an alert when the API stops keeping its promise. No test code to write.

**Goals for the first release.**

- A user can create a monitor in under two minutes without writing a schema by hand
- A removed or retyped field is detected within one check interval and raises one alert, not a flood
- One worker process handles 500 monitors at a one-minute interval with schedule drift under 5 seconds
- The whole system starts with one `docker compose up` command

**Non-goals.** These are left out on purpose so the build finishes in four weeks:

- Load or performance testing
- Multi-step flows (log in, then call a second API with the token)
- Browser or UI checks
- Teams, roles and billing
- GraphQL, gRPC and SOAP; the first version covers JSON over HTTP only

## Features

Ten features make the first release; six more wait until those ten work end to end.

### Must have

| # | Feature | Done when |
| --- | --- | --- |
| F1 | Accounts | A user registers with email and password, logs in, and sees only their own data |
| F2 | Projects | Monitors are grouped under a project (for example “HRMS staging”); a user can create, rename and delete projects |
| F3 | Monitors | A user saves a monitor with name, method (GET or POST), URL, headers, optional JSON body, interval (1, 5, 15 or 60 minutes) and timeout (default 10 seconds) |
| F4 | Contract from a sample | The user clicks “Fetch sample”; the app calls the API once, lists every field with its type, and the user ticks which fields are required. The app stores this as a JSON Schema |
| F5 | Contract rules | Each monitor also holds an expected status code (default 200) and a maximum response time in milliseconds (default 2000) |
| F6 | Scheduled checks | Every active monitor is called at its interval by the worker, with no check skipped or run twice |
| F7 | Results history | Each check stores status code, response time, pass or fail, and a list of violations; the user can page through 30 days of results |
| F8 | Incidents | An incident opens after 2 failed checks in a row and resolves after 2 passes in a row; both thresholds are editable per monitor |
| F9 | Alerts | Opening or resolving an incident sends one email and one webhook call (Slack-compatible JSON); no repeat alerts while the incident stays open |
| F10 | Dashboard | One screen lists monitors with current state, uptime for 24 hours and 7 days, p95 response time, and a “Run now” button |

### Later

| # | Feature | Why it waits |
| --- | --- | --- |
| S1 | WhatsApp alerts | Needs a provider account and approved message templates, which can take days |
| S2 | Drift detection | Reports new fields the contract does not mention; useful, but not a failure |
| S3 | OpenAPI import | Creates monitors from a Swagger file; a large parser task |
| S4 | Public status page | A read-only page per project |
| S5 | Response diff | Shows the last good response beside the failing one |
| S6 | Team members | Sharing a project with other users needs a roles model |

## Architecture and tech stack

The system is three small programs sharing one database and one queue: a web app, an API server and a worker that runs the checks.

```text
Web app (React, Vite, Tailwind)
   |  REST, JSON
   v
API server (Express, Zod, JWT) ---- reads and writes ----> PostgreSQL
   |  schedules                                              ^
   v                                                         | results, incidents
Redis queue (BullMQ repeating jobs) ---- jobs ----> Worker (runs and judges checks)
                                                      |            |
                                 on incident open or resolve     HTTP checks
                                                      v            v
                                        Alerts (email, webhook)   Monitored APIs
```

The API never calls a monitored API on a schedule; it only writes schedules to Redis. The worker picks up each job, calls the target, writes the result to PostgreSQL and sends alerts. The two can be scaled and restarted independently.

### Tech stack

| Layer | Choice | Why |
| --- | --- | --- |
| Language | TypeScript on Node.js 22 | One language across API, worker and web; types catch contract mistakes early |
| API server | Express | Already known; keeps the learning budget for the queue and the engine |
| Validation of requests | Zod | One schema gives both runtime validation and TypeScript types |
| Database | PostgreSQL 16 | Relational data plus JSONB for schemas and violations |
| ORM | Prisma | Already known; typed queries and migrations |
| Queue | BullMQ on Redis 7 | Repeating jobs, retries, concurrency limits and rate limiting are built in |
| Contract validation | Ajv (JSON Schema draft 2020-12) | The standard validator; reports every violation with its field path |
| HTTP client | Node’s built-in `fetch` (undici) | No extra dependency; supports timeouts through `AbortController` |
| Web app | React, Vite, Tailwind CSS, TanStack Query, React Router, Recharts | Fast to build; TanStack Query handles caching and refetching of results |
| Auth | JWT access token (15 minutes) plus refresh token in an httpOnly cookie | Stateless API; the refresh token is not readable by scripts |
| Email | Nodemailer over SMTP | Works with any provider; Mailpit catches mail in local development |
| Logging | Pino | Structured JSON logs with a request ID |
| Tests | Vitest, Supertest, Playwright | Unit, API and browser tests |
| Packaging | Docker and Docker Compose | One command starts everything; the same images deploy |

Confirm current versions of BullMQ, Prisma and Ajv in their official docs when you start; ask Codex to pin exact versions in `package.json`.

### Repository layout

One repository with npm workspaces, so the API, worker and web app share types.

```text
api-contract-checker/
  apps/
    api/          Express server: routes, controllers, services
    worker/       BullMQ worker: executor, validator, incident logic, notifier
    web/          React app
    mock-target/  Tiny Express API with switches to break it (for tests and the demo)
  packages/
    shared/       Zod schemas, TypeScript types, violation codes, constants
    core/         Pure functions: schema inference, validation, incident state machine, SSRF guard
  prisma/
    schema.prisma
    migrations/
  docker-compose.yml
  AGENTS.md       Project rules for Codex
  README.md
```

Keeping `packages/core` free of database and network code makes the hardest logic easy to unit test.

### Layering inside the API

- **Routes** map URLs to controllers and attach middleware (auth, validation, rate limit).
- **Controllers** read the request, call one service, and shape the response. No business logic.
- **Services** hold business logic and are the only layer that calls Prisma.
- **Queue client** is called by services when a monitor is created, changed, paused or deleted.

## Data model

Nine tables cover the build. Every table has `id` (UUID, primary key) and `created_at`; tables that change also have `updated_at`. All timestamps are stored in UTC.

### users

| Column | Type | Notes |
| --- | --- | --- |
| email | text | Unique, stored lower-case |
| password\_hash | text | Argon2id hash |
| name | text |  |

### refresh\_tokens

| Column | Type | Notes |
| --- | --- | --- |
| user\_id | uuid | Foreign key to users, cascade delete |
| token\_hash | text | SHA-256 of the token; the raw token is never stored |
| expires\_at | timestamptz | 7 days from issue |
| revoked\_at | timestamptz | Set on logout or rotation |

### projects

| Column | Type | Notes |
| --- | --- | --- |
| user\_id | uuid | Owner; index |
| name | text | Unique per user |

### monitors

| Column | Type | Notes |
| --- | --- | --- |
| project\_id | uuid | Foreign key, cascade delete; index |
| name | text |  |
| method | enum | GET or POST |
| url | text | http or https only |
| headers\_encrypted | bytea | AES-256-GCM of the headers JSON; see Security |
| body | jsonb | Optional request body |
| interval\_seconds | int | 60, 300, 900 or 3600 |
| timeout\_ms | int | Default 10000, maximum 30000 |
| expected\_status | int | Default 200 |
| max\_response\_ms | int | Default 2000 |
| fail\_threshold | int | Default 2 |
| recover\_threshold | int | Default 2 |
| state | enum | UP, DOWN, PAUSED or PENDING (never checked) |
| consecutive\_failures | int | Maintained by the worker |
| consecutive\_passes | int | Maintained by the worker |
| last\_checked\_at | timestamptz |  |
| active\_contract\_id | uuid | Points to the contract version in force |

### contracts

Contracts are versioned. Editing a contract inserts a new row, so old results still point to the rules they were judged by.

| Column | Type | Notes |
| --- | --- | --- |
| monitor\_id | uuid | Foreign key; index |
| version | int | Starts at 1; unique with monitor\_id |
| json\_schema | jsonb | JSON Schema draft 2020-12 |
| sample\_response | jsonb | The sample it was built from, truncated to 10 KB |

### check\_results

This is the high-volume table: 500 monitors at one minute write 720,000 rows a day.

| Column | Type | Notes |
| --- | --- | --- |
| monitor\_id | uuid | Foreign key |
| contract\_id | uuid | The contract version used |
| scheduled\_at | timestamptz | When the check was due; unique with monitor\_id |
| started\_at | timestamptz | When it ran; the gap from scheduled\_at is the drift |
| passed | boolean |  |
| status\_code | int | Null on network failure |
| response\_ms | int |  |
| response\_bytes | int |  |
| violations | jsonb | Array of `{code, path, expected, actual, message}`; empty when passed |
| response\_snippet | text | First 2 KB of the body, stored only for failed checks |

### incidents

| Column | Type | Notes |
| --- | --- | --- |
| monitor\_id | uuid | Foreign key; index |
| opened\_at | timestamptz |  |
| resolved\_at | timestamptz | Null while open |
| first\_result\_id | uuid | The failed check that opened it |
| summary | text | For example “Missing field data.pf\_amount” |

A partial unique index on `monitor_id` where `resolved_at` is null guarantees one open incident per monitor.

### alert\_channels

| Column | Type | Notes |
| --- | --- | --- |
| project\_id | uuid | Foreign key |
| type | enum | EMAIL or WEBHOOK |
| target\_encrypted | bytea | Email address or webhook URL, encrypted |
| enabled | boolean |  |

### alert\_deliveries

| Column | Type | Notes |
| --- | --- | --- |
| incident\_id | uuid | Foreign key |
| channel\_id | uuid | Foreign key |
| event | enum | OPENED or RESOLVED |
| status | enum | SENT or FAILED |
| attempts | int |  |
| error | text | Last error, if any |

A unique index on (incident\_id, channel\_id, event) makes sending an alert twice impossible, even if a job is retried.

### Indexes and retention

- `check_results (monitor_id, scheduled_at DESC)` serves the history page and the latency chart; add it only if the unique index below proves too slow for newest-first reads.
- `check_results (monitor_id, scheduled_at)` unique, so a retried job cannot insert a duplicate result.
- `incidents (monitor_id, opened_at DESC)`.
- A nightly job deletes check results older than 30 days in batches of 10,000 rows.
- Uptime and p95 for the dashboard are computed with one grouped query over the last 24 hours and 7 days. Measure it with `EXPLAIN ANALYZE` at 1 million rows and record the numbers in the README.

## REST API

The API has 29 endpoints under `/api/v1`, all JSON, all behind a JWT except register, login, refresh and health.

### Conventions

- **Auth header:** `Authorization: Bearer <access token>`.
- **Ownership:** every query filters by the logged-in user’s ID through the project. A resource owned by someone else returns 404, not 403, so IDs cannot be probed.
- **Validation:** every body, query and path parameter is parsed with a Zod schema from `packages/shared`. Failures return 422 with field-level messages.
- **Pagination:** list endpoints take `limit` (default 20, maximum 100) and `cursor`, and return `{ data, nextCursor }`.
- **Errors:** one shape everywhere: `{ "error": { "code": "MONITOR_NOT_FOUND", "message": "...", "details": [] } }`.
- **Status codes:** 200 read or update, 201 create, 204 delete, 400 malformed, 401 not logged in, 404 not found, 409 conflict, 422 validation, 429 rate limited, 500 unexpected.
- **Secrets:** header values are never returned; the API sends header names with values masked as `"********"`.

### Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| POST | /auth/register | Create an account |
| POST | /auth/login | Return an access token; set the refresh cookie |
| POST | /auth/refresh | Rotate the refresh token; return a new access token |
| POST | /auth/logout | Revoke the refresh token |
| GET | /me | Current user |
| GET | /projects | List projects |
| POST | /projects | Create a project |
| PATCH | /projects/:id | Rename a project |
| DELETE | /projects/:id | Delete a project and its monitors |
| GET | /projects/:id/monitors | List monitors with state, uptime and p95 |
| POST | /projects/:id/monitors | Create a monitor with its first contract |
| GET | /monitors/:id | Monitor detail |
| PATCH | /monitors/:id | Edit request settings, thresholds or interval |
| DELETE | /monitors/:id | Delete a monitor and remove its schedule |
| POST | /monitors/:id/pause | Stop scheduled checks |
| POST | /monitors/:id/resume | Restart scheduled checks |
| POST | /monitors/:id/run | Queue one check now; returns the result ID |
| POST | /monitors/sample | Call a URL once and return the inferred fields and schema; saves nothing |
| GET | /monitors/:id/contracts | List contract versions |
| POST | /monitors/:id/contracts | Save a new contract version and make it active |
| GET | /monitors/:id/results | Paged results; filter by `passed`, `from`, `to` |
| GET | /results/:id | One result with violations and snippet |
| GET | /monitors/:id/stats | Uptime and latency series; `range` is 24h or 7d |
| GET | /projects/:id/incidents | Paged incidents; filter by `open` |
| GET, POST | /projects/:id/alert-channels | List or create alert channels |
| PATCH, DELETE | /alert-channels/:id | Enable, disable or remove a channel |
| POST | /alert-channels/:id/test | Send a test alert |

`GET /health` (outside `/api/v1`) returns 200 when PostgreSQL and Redis both answer.

### Example: create a monitor

```json
POST /api/v1/projects/7b0e.../monitors
{
  "name": "Payroll summary",
  "method": "GET",
  "url": "https://staging.example.com/api/payroll/summary",
  "headers": { "Authorization": "Bearer abc123" },
  "intervalSeconds": 300,
  "timeoutMs": 10000,
  "expectedStatus": 200,
  "maxResponseMs": 2000,
  "contract": {
    "type": "object",
    "required": ["employeeId", "netPay", "pfAmount"],
    "properties": {
      "employeeId": { "type": "string" },
      "netPay": { "type": "number" },
      "pfAmount": { "type": "number" }
    }
  }
}
```

### Example: a failed result

```json
{
  "id": "c41d...",
  "passed": false,
  "statusCode": 200,
  "responseMs": 412,
  "violations": [
    {
      "code": "MISSING_FIELD",
      "path": "/pfAmount",
      "expected": "number",
      "actual": null,
      "message": "Required field pfAmount is missing"
    }
  ]
}
```

## Check engine

The worker is the core of the product: it runs every check on time, judges the response in a fixed order, and raises exactly one alert per incident.

### Scheduling

- Each active monitor has one repeating job in BullMQ, keyed by the monitor ID, with the monitor’s interval. BullMQ calls these job schedulers; read its current docs for the exact API before prompting Codex.
- Creating or resuming a monitor adds the schedule. Changing the interval replaces it. Pausing or deleting removes it.
- The first run of each monitor is offset by a random 0 to 30 seconds, so 500 monitors do not fire in the same second.
- On start-up, the API runs a reconcile step: it compares active monitors in PostgreSQL with schedules in Redis and repairs any difference. Redis can be wiped without losing data.
- “Run now” adds a one-off job to the same queue with higher priority.

### Running one check

1. Load the monitor and its active contract. If the monitor is paused or deleted, stop.
2. Decrypt the headers in memory.
3. Pass the URL through the SSRF guard (see Security). A blocked URL is a failed check with code `BLOCKED_URL`.
4. Send the request with an `AbortController` timeout. Do not follow more than 3 redirects, and re-check each redirect target with the SSRF guard.
5. Read at most 1 MB of the body; stop reading beyond that.
6. Record the response time from request start to last byte.
7. Judge the response (next list).
8. In one database transaction: insert the result, update the monitor’s counters and state, and open or resolve an incident if a threshold is crossed.
9. If an incident opened or resolved, add one job per alert channel to the `alerts` queue.

### Judging a response

Checks run in this order and stop at the first group that fails, because later checks mean nothing if an earlier one failed.

| Order | Check | Violation code |
| --- | --- | --- |
| 1 | The request completed | `NETWORK_ERROR`, `TIMEOUT`, `BLOCKED_URL` |
| 2 | Status code equals the expected status | `STATUS_MISMATCH` |
| 3 | The body parses as JSON | `INVALID_JSON` |
| 4 | The body matches the JSON Schema (Ajv with `allErrors` on, so every problem is listed) | `MISSING_FIELD`, `TYPE_MISMATCH`, `SCHEMA_OTHER` |
| 5 | Response time is within the limit | `SLOW_RESPONSE` |

Steps 4 and 5 both run when steps 1 to 3 pass, so a response can be reported as both slow and missing a field. Ajv’s raw errors are mapped to the codes above in one function in `packages/core`, with the field path in JSON Pointer form (`/data/items/0/price`).

### Building a contract from a sample

- Walk the sample JSON and record each field’s path and type: string, number, integer, boolean, object, array or null.
- For arrays, infer the item schema from the first item and mark the array as allowing any length.
- A null value is recorded as “type unknown”; the screen asks the user to pick a type.
- Every field is pre-ticked as required; the user unticks optional ones.
- Extra fields in a real response are allowed (`additionalProperties` stays true). New fields are not failures.

### Incident rules

| Monitor state | Event | Result |
| --- | --- | --- |
| UP or PENDING | A check fails | Add 1 to `consecutive_failures`, reset `consecutive_passes` |
| UP or PENDING | Failures reach `fail_threshold` | State becomes DOWN; open an incident; send OPENED alerts |
| DOWN | A check fails | Reset the pass counter; the incident stays open and no alert is sent |
| DOWN | A check passes | Add 1 to `consecutive_passes` |
| DOWN | Passes reach `recover_threshold` | State becomes UP; resolve the incident; send RESOLVED alerts |

This logic is one pure function: `(monitorState, counters, checkPassed) => (newState, newCounters, action)`. It has no database calls, so every row of the table above becomes a unit test.

### Retries and reliability

- **Network errors:** retry once after 10 seconds before counting the check as failed. This filters out single dropped connections.
- **Worker crashes:** BullMQ returns an unfinished job to the queue. The unique index on (monitor\_id, scheduled\_at) stops a duplicate result.
- **Alert sending:** up to 5 attempts with exponential backoff (30 seconds, doubling). The unique index on alert\_deliveries stops double sends.
- **Concurrency:** the worker runs 20 checks in parallel, with at most 2 at a time against the same host, so the checker never floods a customer’s API.
- **Graceful shutdown:** on SIGTERM the worker stops taking jobs, finishes running ones for up to 30 seconds, then exits.

### Alert content

An OPENED alert states the monitor name, the URL, the first violation in plain words, the time, and a link to the result. Example: “Payroll summary is failing: required field pfAmount is missing. First seen 14:05 IST.” A RESOLVED alert states how long the incident lasted.

## Frontend

The web app has eight screens; the monitor wizard is the one that must feel effortless, because it is the product’s whole pitch.

| Screen | Route | What it shows and does |
| --- | --- | --- |
| Login and register | /login, /register | Email and password forms with inline validation |
| Dashboard | / | Project switcher; a card per monitor with state badge, uptime (24h, 7d), p95 response time, last check time, “Run now”; a banner listing open incidents |
| New monitor wizard | /monitors/new | Three steps, described below |
| Monitor detail | /monitors/:id | Response-time line chart (24h or 7d), pass and fail strip, results table, incident list, pause and edit buttons |
| Result detail | /results/:id | Violations in plain words, the contract version used, and the response snippet with the failing path highlighted |
| Incidents | /incidents | Open and resolved incidents with duration and first violation |
| Alert channels | /settings/alerts | Add an email or webhook, send a test alert, enable or disable |
| Account | /settings/account | Name, password change, logout |

### New monitor wizard

1. **Request.** Name, method, URL, headers (key and value rows, values hidden like passwords), optional body, interval. A “Fetch sample” button calls the API once and shows the status code and response time.
2. **Contract.** A tree of every field in the sample with its detected type and a “required” tick box. Expected status and maximum response time sit above the tree. A side panel shows the generated JSON Schema for users who want to read it.
3. **Alerts.** Pick existing channels or add one. A summary line reads: “We will call this API every 5 minutes and alert you after 2 failed checks.”

### Frontend rules

- **Server state** lives in TanStack Query; no global store is needed. The dashboard refetches every 30 seconds.
- **Forms** use React Hook Form with the same Zod schemas the API uses, imported from `packages/shared`.
- **Auth:** the access token is held in memory only. On a 401, the app calls `/auth/refresh` once and retries the request.
- **Every list** has a loading state, an empty state with a call to action, and an error state with a retry button.
- **Times** are stored in UTC and shown in the browser’s time zone.
- **Accessibility:** every input has a label, state is never shown by colour alone (the badge carries the word UP or DOWN), and the wizard works by keyboard.

## Security

The largest risk is that this product makes HTTP requests to addresses users type in, so an attacker could point it at private systems. That attack is called server-side request forgery (SSRF), and the guard against it is the first security task.

### SSRF guard

- Allow only `http` and `https` URLs, and only ports 80, 443 and 1024 to 65535.
- Resolve the hostname to IP addresses first, then reject the request if any address is loopback (127.0.0.0/8, ::1), private (10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16), link-local (169.254.0.0/16, which includes cloud metadata services), or unique-local IPv6 (fc00::/7).
- Connect to the IP address that was checked, not to the hostname again. Otherwise an attacker’s DNS can answer with a safe address for the check and a private one for the request.
- Apply the same guard to every redirect target.
- An environment variable `ALLOW_PRIVATE_TARGETS=true` switches the guard off for local development and the demo’s mock API only. It defaults to false.

### Secrets

- **Request headers and alert targets** are encrypted with AES-256-GCM before they reach the database. The key comes from the environment variable `ENCRYPTION_KEY` and is never stored in the repository.
- **API responses** never include header values.
- **Logs** never include headers, request bodies or tokens. Pino’s redaction list covers `authorization`, `cookie` and `password`.
- **Response snippets** are stored only for failed checks and capped at 2 KB, because responses can hold personal data.

### Accounts and sessions

- Passwords are hashed with Argon2id; minimum length is 10 characters.
- Access tokens last 15 minutes. Refresh tokens last 7 days, are stored hashed, rotate on every use, and sit in an httpOnly, Secure, SameSite=Strict cookie.
- Login allows 5 attempts per email per 15 minutes; registration allows 10 per IP address per hour.
- Login errors say “email or password is incorrect” and never reveal which one.

### API hardening

- Helmet sets security headers; CORS allows only the web app’s origin.
- Every route validates its input with Zod; unknown fields are stripped.
- Request bodies are capped at 100 KB.
- A general rate limit of 120 requests per minute per user applies to all routes.
- Prisma’s parameterised queries prevent SQL injection; no raw SQL is built from user input.

### Abuse limits

- 20 monitors per user and a minimum interval of 60 seconds.
- “Run now” and “Fetch sample” are limited to 10 calls per minute per user.
- Outgoing requests send the header `User-Agent: ApiContractChecker/1.0`, so API owners can identify and block the checker.

## Testing strategy

Tests concentrate where a bug would send a false alert or miss a real one: the validator, the incident rules and the SSRF guard. Target 90% line coverage on `packages/core` and 70% on the API.

| Level | Tool | What it covers |
| --- | --- | --- |
| Unit | Vitest | Schema inference from samples; mapping Ajv errors to violation codes; every row of the incident rules table; SSRF guard against a list of allowed and blocked addresses; encryption round trip |
| API | Vitest and Supertest against a real PostgreSQL in Docker | Each endpoint’s success case, validation failure, missing token, and access to another user’s resource (must return 404) |
| Worker | Vitest with the mock target API | A passing check; each violation code; timeout; one retry on network error; no duplicate result when the same job runs twice; one alert per incident |
| Browser | Playwright | Three journeys: register and create a monitor through the wizard; break the mock API and see the incident appear; fix it and see it resolve |
| Load | A seed script plus the mock target | 500 monitors at 60 seconds for 30 minutes; record schedule drift, worker CPU and database write rate |

### The mock target API

`apps/mock-target` is a small Express app that serves a sample payroll response and exposes switches:

- `POST /_control/drop-field?name=pfAmount` removes a field
- `POST /_control/change-type?name=netPay&to=string` changes a type
- `POST /_control/delay?ms=5000` slows responses
- `POST /_control/status?code=500` forces a status code
- `POST /_control/reset` restores normal behaviour

The same app drives the worker tests, the Playwright tests and the live demo.

### Continuous integration

A GitHub Actions workflow runs on every push and pull request: install, lint (ESLint), type-check (`tsc --noEmit`), unit and API tests with PostgreSQL and Redis as service containers, then build the Docker images. A red build blocks the merge.

## Deployment and environments

Everything runs in Docker, so the laptop, the CI run and the hosted demo use the same images.

### Local development

`docker compose up` starts seven containers: `postgres`, `redis`, `api` (port 4000), `worker`, `web` (port 5173), `mock-target` (port 4100) and `mailpit` (a local inbox on port 8025 that catches alert emails).

### Environment variables

| Variable | Used by | Purpose |
| --- | --- | --- |
| DATABASE\_URL | api, worker | PostgreSQL connection string |
| REDIS\_URL | api, worker | Redis connection string |
| JWT\_ACCESS\_SECRET | api | Signs access tokens |
| ENCRYPTION\_KEY | api, worker | 32-byte key, base64, for AES-256-GCM |
| WEB\_ORIGIN | api | Allowed CORS origin |
| SMTP\_HOST, SMTP\_PORT, SMTP\_USER, SMTP\_PASS, MAIL\_FROM | worker | Alert email |
| APP\_BASE\_URL | worker | Builds links inside alerts |
| WORKER\_CONCURRENCY | worker | Default 20 |
| ALLOW\_PRIVATE\_TARGETS | api, worker | Default false; true only for local runs |
| VITE\_API\_URL | web | API base URL at build time |

A committed `.env.example` lists every variable with a safe placeholder. The real `.env` is in `.gitignore`. The API and worker validate their variables with Zod at start-up and exit with a clear message if one is missing.

### Hosted demo

- The project needs a public demo URL. Any host that runs Docker containers with managed PostgreSQL and Redis will do, for example Render or Railway. Check their current free-tier limits before choosing, because a free service that sleeps will stop the worker.
- Serve the web app and the API from the same site (for example `app.example.com` and `app.example.com/api`), so the SameSite=Strict refresh cookie works.
- Run `prisma migrate deploy` as a release step before the API starts.
- The hosted demo includes the mock target as a public service, so visitors can break an API and watch the alert arrive.

### Operations

- `GET /health` on the API; the worker writes a heartbeat key to Redis every 15 seconds, and the dashboard shows a warning if it is older than 60 seconds.
- Logs are JSON on standard output with a request ID or job ID on every line.
- A seed script creates a demo user, one project and five monitors pointed at the mock target.

## Demo and README

### Demo script

1. **Problem (20 seconds).** “A backend change removed one field from a payroll API. The payslip screen showed a blank, and nobody knew until salary day.”
2. **Create a monitor (50 seconds).** Paste the mock payroll URL, click “Fetch sample”, leave the fields ticked, choose a one-minute interval, save.
3. **Break the API (40 seconds).** Call the mock target’s drop-field switch for `pfAmount`. Show the dashboard turning DOWN after two checks and the alert email arriving.
4. **Read the result (30 seconds).** Open the failed result: “Required field pfAmount is missing”, with the path highlighted in the response.
5. **Fix and recover (20 seconds).** Reset the mock target. Show the incident resolving and the recovery email.
6. **Engineering (20 seconds).** One slide: the architecture diagram, the load-test numbers and the test count.

For the recording, set the demo monitor’s interval to 60 seconds and both thresholds to 1, so nothing on screen waits longer than a minute.

### README contents

- What it does, in two sentences, with a screenshot of the dashboard
- Live demo URL and demo login
- The architecture diagram
- How to run it: `git clone`, copy `.env.example`, `docker compose up`
- How it was built with Codex: the AGENTS.md file, the step-by-step workflow, and two or three prompts that worked well
- Measured numbers from the load test
- Known limits and what comes next