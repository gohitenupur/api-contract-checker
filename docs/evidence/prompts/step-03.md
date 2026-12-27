# Step 03 prompts

## Original prompt

```text
Read AGENTS.md and docs/plan.md, section "Check engine". In packages/core,
implement three pure modules with tests. No database, network or
environment access.

1. inferSchema(sample): walks a JSON value and returns a JSON Schema
   (draft 2020-12) plus a flat list of { path, type } for the UI, with
   paths in JSON Pointer form. Arrays take their item schema from the
   first item. Null values get no type. All object properties are listed
   as required. additionalProperties stays true.

2. validateResponse({ statusCode, bodyText, responseMs }, contract):
   contract = { expectedStatus, maxResponseMs, jsonSchema }.
   Returns { passed, violations }, each violation =
   { code, path, expected, actual, message }.
   Order: status (STATUS_MISMATCH), JSON parse (INVALID_JSON), schema
   with Ajv, allErrors true (MISSING_FIELD, TYPE_MISMATCH, SCHEMA_OTHER),
   response time (SLOW_RESPONSE). Stop after a status or parse failure.
   Schema and response-time checks both run when the first two pass.
   Messages are plain language, for example
   "Required field pfAmount is missing".

3. nextIncidentState(state, counters, passed, thresholds): returns
   { state, counters, action } where action is NONE, OPEN or RESOLVE.
   Rules:
   - UP or PENDING, check fails: consecutiveFailures + 1, passes reset to 0
   - UP or PENDING, failures reach failThreshold: state DOWN, action OPEN
   - UP or PENDING, check passes: failures reset to 0; PENDING becomes UP
   - DOWN, check fails: passes reset to 0, action NONE
   - DOWN, check passes: consecutivePasses + 1
   - DOWN, passes reach recoverThreshold: state UP, action RESOLVE,
     both counters reset
   - PAUSED: no change, action NONE

Put the violation codes and shared types in packages/shared. Write Vitest
tests for every violation code, nested objects and arrays in
inferSchema, and every incident rule above including thresholds of 1.
State any dependency you add and why. Propose the function signatures
and file list first and wait for my approval.
```

## Approval and additions

```text
Approved with these additions:

1. inferSchema infers "number" for all numeric values, never "integer".
2. inferSchema handles: an empty array (items schema omitted, any items
   allowed), a top-level array, and a top-level primitive. Add tests.
3. validateResponse never throws. If the schema itself is invalid or
   cannot be compiled, return passed false with one SCHEMA_OTHER
   violation whose message says the contract is invalid.
4. Export compileContract(contract) that returns a reusable validator,
   and make validateResponse accept either a contract or a compiled
   validator, so the worker can cache compilation. Keep core pure: no
   module-level cache.
5. Cap violations at 50 and add a final violation-count field
   (totalViolations) so the caller knows if the list was cut.
6. Ajv options: allErrors true, strict false, and no remote $ref
   loading.

Also add these incident tests: failThreshold 1 from PENDING opens an
incident on the first failure; recoverThreshold 1 resolves on the first
pass; a pass between two failures resets the failure counter so no
incident opens.

Then run lint, typecheck and test and show me the output.
```

## Test setup request

```text
Review this repository task and propose an implementation plan only; do not edit files. Make `npm test` work without manually setting environment variables. Four requirements: (1) load .env automatically for test runs, (2) perform one-time test-database setup/migrations before the suite, (3) provide a clear actionable error when the test database is unavailable or configuration is missing, and (4) add a Getting started section to README.md. Read AGENTS.md and inspect the existing test setup. Identify exact files to change, dependencies, and verification commands. The repository rule requires proposing files before edits.
```

The plan was approved with these additions:

```text
Approved. Two notes:
1. In README.md, add the Getting started section without removing the
   existing content.
2. Make sure the new tests/ folder is covered by lint and typecheck.
```

## Threshold experiment request

```text
Proceed, now that the file is committed. Change the recovery threshold
comparison from >= to >, run npm test, and show me which tests fail and
their messages. Then run "git restore packages/core/src/incident-state.ts"
and run the checks again. Also repeat the same experiment once for the
failure threshold comparison.
```
