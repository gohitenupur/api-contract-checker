import { describe, expect, it } from "vitest";

import { inferSchema } from "./infer-schema.js";
import type { JsonValue } from "@api/shared";

describe("inferSchema", () => {
  it.each(["constructor", "toString", "valueOf", "hasOwnProperty"])(
    "keeps an inherited-looking field named %s",
    (name) => {
      const sample = JSON.parse(`{"${name}":"value"}`) as JsonValue;
      const result = inferSchema(sample);

      expect(Object.prototype.hasOwnProperty.call(result.schema.properties, name)).toBe(true);
      expect(result.schema.required).toEqual([name]);
      expect(result.fields).toContainEqual({ path: `/${name}`, type: "string" });
    }
  );

  it.each([
    { kind: "string", value: "value" },
    { kind: "object", value: { nested: true } },
    { kind: "array", value: [{ nested: true }] }
  ])("requires __proto__ without inferring a type or children from a $kind sample", ({ value }) => {
    const result = inferSchema({ ["__proto__"]: value });

    expect(Object.prototype.hasOwnProperty.call(result.schema.properties, "__proto__")).toBe(true);
    expect(result.schema.properties).toEqual({ ["__proto__"]: {} });
    expect(result.schema.required).toEqual(["__proto__"]);
    expect(result.fields).toStrictEqual([{ path: "", type: "object" }, { path: "/__proto__" }]);
  });

  it("infers nested objects, required properties, escaped pointers, and numeric values", () => {
    const result = inferSchema({
      pfAmount: 12,
      customer: {
        name: "Ada",
        "a/b": true,
        nullable: null
      }
    });

    expect(result.schema).toEqual({
      $schema: "https://json-schema.org/draft/2020-12/schema",
      type: "object",
      properties: {
        pfAmount: { type: "number" },
        customer: {
          type: "object",
          properties: {
            name: { type: "string" },
            "a/b": { type: "boolean" },
            nullable: {}
          },
          required: ["name", "a/b", "nullable"],
          additionalProperties: true
        }
      },
      required: ["pfAmount", "customer"],
      additionalProperties: true
    });
    expect(result.fields).toEqual([
      { path: "", type: "object" },
      { path: "/pfAmount", type: "number" },
      { path: "/customer", type: "object" },
      { path: "/customer/name", type: "string" },
      { path: "/customer/a~1b", type: "boolean" },
      { path: "/customer/nullable" }
    ]);
  });

  it("uses the first array item to infer item schemas", () => {
    const result = inferSchema({ items: [{ price: 4.5, tags: ["one"] }] });

    expect(result.schema).toEqual({
      $schema: "https://json-schema.org/draft/2020-12/schema",
      type: "object",
      properties: {
        items: {
          type: "array",
          items: {
            type: "object",
            properties: {
              price: { type: "number" },
              tags: { type: "array", items: { type: "string" } }
            },
            required: ["price", "tags"],
            additionalProperties: true
          }
        }
      },
      required: ["items"],
      additionalProperties: true
    });
    expect(result.fields).toContainEqual({ path: "/items/0/price", type: "number" });
    expect(result.fields).toContainEqual({ path: "/items/0/tags/0", type: "string" });
  });

  it("omits items for an empty array", () => {
    expect(inferSchema([])).toEqual({
      schema: {
        $schema: "https://json-schema.org/draft/2020-12/schema",
        type: "array"
      },
      fields: [{ path: "", type: "array" }]
    });
  });

  it("handles a top-level primitive and a top-level null", () => {
    expect(inferSchema(42)).toEqual({
      schema: {
        $schema: "https://json-schema.org/draft/2020-12/schema",
        type: "number"
      },
      fields: [{ path: "", type: "number" }]
    });
    expect(inferSchema(null)).toEqual({
      schema: { $schema: "https://json-schema.org/draft/2020-12/schema" },
      fields: [{ path: "" }]
    });
  });
});
