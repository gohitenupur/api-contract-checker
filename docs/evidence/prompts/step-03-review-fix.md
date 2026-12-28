# Step 03 review-fix prompts

## Prototype-name review prompt

```text
Fix the two review findings in packages/core:

1. validate-response.ts: required-property checks must use own
   properties only, so inherited names such as constructor, toString,
   valueOf and hasOwnProperty do not satisfy "required". Use Ajv's
   ownProperties option if that is the correct fix, and tell me what
   else that option changes.
2. infer-schema.ts: build the properties map so that a key named
   __proto__ becomes a real own property and survives JSON
   serialization.
3. Check the helper functions that read values by key (atJsonPointer,
   describeLocation) for the same class of problem.
4. Tests: for each of the names constructor, toString, valueOf,
   hasOwnProperty and __proto__: (a) inferSchema keeps the field,
   (b) a response containing the field passes, (c) a response missing
   it fails with MISSING_FIELD.

Propose first, then run lint, typecheck and test.
```

## Round-trip-test addition

```text
Approved, with one addition: a round-trip test. For each of the five
names, run inferSchema on a sample containing the field, pass the schema
through JSON.stringify and JSON.parse (as the database will), compile it
with compileContract, and confirm that a response with the field passes
and a response without it fails with MISSING_FIELD.
```

## Database-free unit-test prompt

```text
Add an npm script "test:unit" that runs only the tests in packages/core
and packages/shared, without the global database setup, so pure logic
can be tested when PostgreSQL is not running. "npm test" keeps running
everything. Mention both commands in the README's Getting started
section. Propose first.
```
