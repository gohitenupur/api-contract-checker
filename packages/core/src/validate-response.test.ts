import { describe, expect, it } from "vitest";

import { compileContract, validateResponse } from "./validate-response.js";
import type { Contract } from "@api/shared";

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
