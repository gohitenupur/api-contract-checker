import type {
  InferredField,
  InferredFieldType,
  InferredSchema,
  JsonValue
} from "@api/shared";

const DRAFT_2020_12 = "https://json-schema.org/draft/2020-12/schema";

function escapeJsonPointerSegment(segment: string): string {
  return segment.replaceAll("~", "~0").replaceAll("/", "~1");
}

function valueType(value: JsonValue): InferredFieldType | undefined {
  if (value === null) {
    return undefined;
  }

  if (Array.isArray(value)) {
    return "array";
  }

  if (typeof value === "object") {
    return "object";
  }

  if (typeof value === "number") {
    return "number";
  }

  return typeof value as "string" | "boolean";
}

function inferNode(value: JsonValue, path: string, fields: InferredField[]): Record<string, unknown> {
  const type = valueType(value);
  fields.push(type === undefined ? { path } : { path, type });

  if (value === null) {
    return {};
  }

  if (Array.isArray(value)) {
    const schema: Record<string, unknown> = { type: "array" };
    const firstItem = value[0];
    if (firstItem !== undefined) {
      schema.items = inferNode(firstItem, `${path}/0`, fields);
    }
    return schema;
  }

  if (typeof value === "object") {
    const properties: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
    const keys = Object.keys(value);

    for (const key of keys) {
      // Ajv skips __proto__ in properties, so infer no type or nested constraints for it.
      const sample = key === "__proto__" ? null : value[key];
      properties[key] = inferNode(sample, `${path}/${escapeJsonPointerSegment(key)}`, fields);
    }

    const schema: Record<string, unknown> = {
      type: "object",
      properties,
      additionalProperties: true
    };
    if (keys.length > 0) {
      schema.required = keys;
    }
    return schema;
  }

  return { type };
}

export function inferSchema(sample: JsonValue): InferredSchema {
  const fields: InferredField[] = [];
  const schema = inferNode(sample, "", fields);
  return {
    schema: {
      $schema: DRAFT_2020_12,
      ...schema
    },
    fields
  };
}
