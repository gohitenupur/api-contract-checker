import { describe, expect, it } from "vitest";

import { compileContract, validateResponse } from "./validate-response.js";
import { inferSchema } from "./infer-schema.js";
import type { Contract, JsonValue } from "@api/shared";

const contract: Contract = {
  expectedStatus: 200,
  maxResponseMs: 100,
  jsonSchema: {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    type: "object",
    properties: {
      pfAmount: { type: "number" },
      details: {
        type: "object",
        properties: { name: { type: "string" } },
        required: ["name"]
      }
    },
    required: ["pfAmount", "details"]
  }
};

const input = (bodyText: string, responseMs = 50) => ({
  statusCode: 200,
  bodyText,
  responseMs
});

describe("validateResponse", () => {
  it.each(["constructor", "toString", "valueOf", "hasOwnProperty", "__proto__"])(
    "round-trips an inferred %s field through JSON and validates ownership",
    (name) => {
      const sample = JSON.parse(`{"${name}":"value"}`) as JsonValue;
      const inferred = inferSchema(sample);
      const jsonSchema = JSON.parse(JSON.stringify(inferred.schema)) as Contract["jsonSchema"];
      const compiled = compileContract({
        expectedStatus: 200,
        maxResponseMs: 100,
        jsonSchema
      });

      expect(validateResponse(input(JSON.stringify({ [name]: "value" })), compiled)).toEqual({
        passed: true,
        violations: [],
        totalViolations: 0
      });

      const numeric = validateResponse(input(JSON.stringify({ [name]: 42 })), compiled);
      if (name === "__proto__") {
        expect(numeric).toEqual({ passed: true, violations: [], totalViolations: 0 });
      } else {
        expect(numeric.violations).toContainEqual(expect.objectContaining({
          code: "TYPE_MISMATCH",
          path: `/${name}`,
          actual: "number"
        }));
      }

      const missing = validateResponse(input("{}"), compiled);
      expect(missing.passed).toBe(false);
      expect(missing.violations).toContainEqual(expect.objectContaining({
        code: "MISSING_FIELD",
        path: `/${name}`
      }));
    }
  );

  it.each([
    { keyword: "const", jsonSchema: { const: { id: 1 } } },
    { keyword: "enum", jsonSchema: { enum: [{ id: 1 }, { id: 2 }] } }
  ])("compares object values by content for $keyword", ({ keyword, jsonSchema }) => {
    const compiled = compileContract({ ...contract, jsonSchema });

    expect(validateResponse(input('{"id":1}'), compiled).passed).toBe(true);
    expect(validateResponse(input('{"id":3}'), compiled)).toMatchObject({
      passed: false,
      violations: [{ code: "SCHEMA_OTHER", expected: keyword, path: "" }]
    });
  });

  it("resolves a local $ref to a schema in $defs", () => {
    const compiled = compileContract({
      ...contract,
      jsonSchema: {
        $defs: { amount: { type: "number" } },
        type: "object",
        properties: { price: { $ref: "#/$defs/amount" } }
      }
    });

    expect(validateResponse(input('{"price":12}'), compiled).passed).toBe(true);
    expect(validateResponse(input('{"price":"12"}'), compiled)).toMatchObject({
      passed: false,
      violations: [{ code: "TYPE_MISMATCH", path: "/price" }]
    });
  });

  it("preserves __proto__ as a reference target for another property", () => {
    const compiled = compileContract({
      ...contract,
      jsonSchema: {
        type: "object",
        properties: {
          ["__proto__"]: { type: "string" },
          alias: { $ref: "#/properties/__proto__" }
        }
      }
    });

    expect(validateResponse(input('{"alias":"valid"}'), compiled).passed).toBe(true);
    expect(validateResponse(input('{"alias":42}'), compiled)).toMatchObject({
      passed: false,
      violations: [{ code: "TYPE_MISMATCH", path: "/alias" }]
    });
  });

  it("reports a status mismatch and stops", () => {
    const result = validateResponse({ ...input("not json"), statusCode: 500 }, contract);

    expect(result).toEqual({
      passed: false,
      totalViolations: 1,
      violations: [expect.objectContaining({ code: "STATUS_MISMATCH" })]
    });
  });

  it("reports invalid JSON and stops", () => {
    const result = validateResponse(input("{"), contract);

    expect(result).toEqual({
      passed: false,
      totalViolations: 1,
      violations: [expect.objectContaining({ code: "INVALID_JSON" })]
    });
  });

  it("reports missing fields, type mismatches, and other schema errors", () => {
    const result = validateResponse(input(JSON.stringify({ details: { name: 4 }, extra: true })), {
      ...contract,
      jsonSchema: {
        ...contract.jsonSchema,
        additionalProperties: false
      }
    });
    const codes = result.violations.map((violation) => violation.code);

    expect(codes).toContain("MISSING_FIELD");
    expect(codes).toContain("TYPE_MISMATCH");
    expect(codes).toContain("SCHEMA_OTHER");
    expect(result.violations.find((violation) => violation.code === "MISSING_FIELD")).toMatchObject({
      path: "/pfAmount",
      message: "Required field pfAmount is missing"
    });
  });

  it("reports slow responses alongside schema violations", () => {
    const result = validateResponse(input(JSON.stringify({}), 101), contract);

    expect(result.violations.map((violation) => violation.code)).toEqual([
      "MISSING_FIELD",
      "MISSING_FIELD",
      "SLOW_RESPONSE"
    ]);
  });

  it("caps violations at 50 and reports the total", () => {
    const required = Array.from({ length: 55 }, (_, index) => `field${index}`);
    const result = validateResponse(input("{}"), {
      ...contract,
      jsonSchema: { type: "object", required }
    });

    expect(result.violations).toHaveLength(50);
    expect(result.totalViolations).toBe(55);
  });

  it("returns one schema violation when the contract is invalid", () => {
    const result = validateResponse(input("{}"), {
      ...contract,
      jsonSchema: { type: "not-a-json-schema-type" }
    });

    expect(result).toEqual({
      passed: false,
      totalViolations: 1,
      violations: [expect.objectContaining({
        code: "SCHEMA_OTHER",
        message: "The contract is invalid"
      })]
    });
  });

  it.each([
    ["missing expectedStatus", { maxResponseMs: 100, jsonSchema: {} }],
    ["non-numeric expectedStatus", { ...contract, expectedStatus: "200" }],
    ["non-object jsonSchema", { ...contract, jsonSchema: "object" }]
  ])("reports an invalid contract before checking status: %s", (_description, invalidContract) => {
    const result = validateResponse(input("{}"), invalidContract as unknown as Contract);

    expect(result).toEqual({
      passed: false,
      totalViolations: 1,
      violations: [expect.objectContaining({ code: "SCHEMA_OTHER", message: "The contract is invalid" })]
    });
  });

  it("reports an invalid compiled contract before checking status or parsing", () => {
    const compiled = compileContract({ ...contract, expectedStatus: "200" } as unknown as Contract);
    const result = validateResponse(input("not json"), compiled);
    expect(result.violations).toEqual([
      expect.objectContaining({ code: "SCHEMA_OTHER", message: "The contract is invalid" })
    ]);
    expect(result.totalViolations).toBe(1);
  });

  it("describes field and root type mismatches in plain language", () => {
    const field = validateResponse(input('{"netPay":"12"}'), {
      ...contract,
      jsonSchema: { type: "object", properties: { netPay: { type: "number" } } }
    });
    expect(field.violations).toContainEqual(expect.objectContaining({
      code: "TYPE_MISMATCH", path: "/netPay", message: "Field netPay should be a number but was a string"
    }));

    const root = validateResponse(input("[]"), { ...contract, jsonSchema: { type: "object" } });
    expect(root.violations).toContainEqual(expect.objectContaining({
      code: "TYPE_MISMATCH", path: "", message: "Response body should be an object but was an array"
    }));
  });

  it("describes a null value without an article", () => {
    const result = validateResponse(input('{"netPay":null}'), {
      ...contract,
      jsonSchema: { type: "object", properties: { netPay: { type: "number" } } }
    });
    expect(result.violations).toContainEqual(expect.objectContaining({
      code: "TYPE_MISMATCH", path: "/netPay", message: "Field netPay should be a number but was null"
    }));
  });

  it("identifies the location of a missing field in an array", () => {
    const result = validateResponse(input('{"items":[{"price":1},{"price":2},{"price":3},{}]}'), {
      ...contract,
      jsonSchema: {
        type: "object",
        properties: {
          items: { type: "array", items: { type: "object", required: ["price"] } }
        }
      }
    });
    expect(result.violations).toContainEqual(expect.objectContaining({
      code: "MISSING_FIELD", path: "/items/3/price", message: "Required field price is missing in items[3]"
    }));
  });

  it("accepts a reusable compiled contract", () => {
    const compiled = compileContract(contract);
    const result = validateResponse(input(JSON.stringify({ pfAmount: 12, details: { name: "Ada" } })), compiled);

    expect(result).toEqual({ passed: true, violations: [], totalViolations: 0 });
  });

  it("never throws for an invalid contract", () => {
    expect(() => validateResponse(input("{}"), {
      ...contract,
      jsonSchema: { $ref: "https://example.invalid/schema.json" }
    })).not.toThrow();
  });
});
