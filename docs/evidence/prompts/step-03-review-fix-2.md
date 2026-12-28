# Step 03 review fix 2

```text
Two review findings come from normalizeSchemaForAjv in
packages/core/src/validate-response.ts. That function was not part of
the approved plan. Remove it.

1. Delete normalizeSchemaForAjv, isRecord and PROTO_PROPERTY_PATTERN if
   nothing else uses them. compileSchema passes the contract's schema
   to Ajv unchanged.
2. Run the tests. If any test fails without the function, do not
   restore it: report the failing test and why, and wait.
3. Add regression tests: (a) a contract using const and enum with
   object values accepts a matching response and rejects a different
   one; (b) a contract using $defs and $ref validates correctly;
   (c) the five special-name round-trip tests still pass.
4. Add to the README's Known limits: a hand-written contract that puts
   a type on a property named __proto__ will not have that type
   enforced.

Propose first. Then run lint, typecheck and test:unit.
```
