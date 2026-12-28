import { Ajv2020 } from "ajv/dist/2020.js";
import type { ErrorObject, ValidateFunction } from "ajv";
import {
  VIOLATION_CODES,
  type Contract,
  type JsonSchema,
  type ValidateResponseInput,
  type ValidationResult,
  type Violation
} from "@api/shared";

const MAX_VIOLATIONS = 50;
const PROTO_PROPERTY_PATTERN = "^(?:__proto__)$";

export interface CompiledContract {
  readonly expectedStatus: number;
  readonly maxResponseMs: number;
  readonly validate: ContractValidator;
  readonly compilationError: boolean;
}

interface ContractValidator {
  (data: unknown): boolean;
  errors?: ErrorObject[] | null;
}

function escapeJsonPointerSegment(segment: string): string {
  return segment.replaceAll("~", "~0").replaceAll("/", "~1");
}

function schemaOther(message: string): Violation {
  return {
    code: VIOLATION_CODES.SCHEMA_OTHER,
    path: "",
    expected: "valid contract",
    actual: "invalid contract",
    message
  };
}

function invalidJson(): Violation {
  return {
    code: VIOLATION_CODES.INVALID_JSON,
    path: "",
    expected: "valid JSON",
    actual: "invalid JSON",
    message: "Response body is not valid JSON"
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeSchemaForAjv(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(normalizeSchemaForAjv);
  }

  if (!isRecord(value)) {
    return value;
  }

  const normalized: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  for (const [key, nestedValue] of Object.entries(value)) {
    normalized[key] = normalizeSchemaForAjv(nestedValue);
  }

  const properties = normalized.properties;
  if (isRecord(properties) && Object.prototype.hasOwnProperty.call(properties, "__proto__")) {
    const protoSchema = properties["__proto__"];
    delete properties["__proto__"];

    const patternProperties = isRecord(normalized.patternProperties)
      ? normalized.patternProperties
      : (Object.create(null) as Record<string, unknown>);
    const existingPatternSchema = patternProperties[PROTO_PROPERTY_PATTERN];
    patternProperties[PROTO_PROPERTY_PATTERN] = existingPatternSchema === undefined
      ? protoSchema
      : { allOf: [existingPatternSchema, protoSchema] };
    normalized.patternProperties = patternProperties;
  }

  return normalized;
}

function compileSchema(jsonSchema: JsonSchema): ValidateFunction {
  const ajv = new Ajv2020({ allErrors: true, ownProperties: true, strict: false });
  return ajv.compile(normalizeSchemaForAjv(jsonSchema) as JsonSchema);
}

export function compileContract(contract: Contract): CompiledContract {
  const expectedStatus =
    typeof contract?.expectedStatus === "number" ? contract.expectedStatus : Number.NaN;
  const maxResponseMs =
    typeof contract?.maxResponseMs === "number" ? contract.maxResponseMs : Number.NaN;

  try {
    if (
      typeof contract !== "object" ||
      contract === null ||
      typeof contract.expectedStatus !== "number" ||
      !Number.isFinite(contract.expectedStatus) ||
      typeof contract.maxResponseMs !== "number" ||
      !Number.isFinite(contract.maxResponseMs) ||
      typeof contract.jsonSchema !== "object" ||
      contract.jsonSchema === null ||
      Array.isArray(contract.jsonSchema)
    ) {
      throw new Error("invalid contract");
    }

    return {
      expectedStatus: contract.expectedStatus,
      maxResponseMs: contract.maxResponseMs,
      validate: compileSchema(contract.jsonSchema),
      compilationError: false
    };
  } catch {
    return {
      expectedStatus,
      maxResponseMs,
      validate: () => false,
      compilationError: true
    };
  }
}

function isCompiledContract(value: Contract | CompiledContract): value is CompiledContract {
  return "validate" in value && typeof value.validate === "function";
}

function actualType(value: unknown): string {
  if (value === null) {
    return "null";
  }
  if (Array.isArray(value)) {
    return "array";
  }
  if (typeof value === "number") {
    return "number";
  }
  return typeof value;
}

function atJsonPointer(value: unknown, pointer: string): unknown {
  if (pointer === "") {
    return value;
  }

  let current = value;
  for (const segment of pointer.slice(1).split("/")) {
    const key = segment.replaceAll("~1", "/").replaceAll("~0", "~");
    if (typeof current === "object" && current !== null) {
      if (!Object.prototype.hasOwnProperty.call(current, key)) {
        return undefined;
      }
      current = (current as Record<string, unknown>)[key];
    } else {
      return undefined;
    }
  }
  return current;
}

function pointerSegments(pointer: string): string[] {
  return pointer === "" ? [] : pointer.slice(1).split("/").map((segment) =>
    segment.replaceAll("~1", "/").replaceAll("~0", "~")
  );
}

function describeLocation(body: unknown, pointer: string): string {
  let current = body;
  let location = "";
  for (const segment of pointerSegments(pointer)) {
    if (Array.isArray(current)) {
      location += `[${segment}]`;
      current = Object.prototype.hasOwnProperty.call(current, segment)
        ? current[Number(segment)]
        : undefined;
    } else {
      location += `${location ? "." : ""}${segment}`;
      current = typeof current === "object" && current !== null && Object.prototype.hasOwnProperty.call(current, segment)
        ? (current as Record<string, unknown>)[segment]
        : undefined;
    }
  }
  return location;
}

function indefiniteArticle(type: string): string {
  return /^[aeiou]/i.test(type) ? "an" : "a";
}

function mapSchemaError(error: ErrorObject, body: unknown): Violation {
  if (error.keyword === "required") {
    const missingProperty = String(error.params.missingProperty);
    const path = `${error.instancePath}/${escapeJsonPointerSegment(missingProperty)}`;
    return {
      code: VIOLATION_CODES.MISSING_FIELD,
      path,
      expected: "present",
      actual: "missing",
      message: `Required field ${missingProperty} is missing${error.instancePath ? ` in ${describeLocation(body, error.instancePath)}` : ""}`
    };
  }

  if (error.keyword === "type") {
    const value = atJsonPointer(body, error.instancePath);
    const expected = String(error.params.type);
    const actual = actualType(value);
    const name = pointerSegments(error.instancePath).at(-1);
    return {
      code: VIOLATION_CODES.TYPE_MISMATCH,
      path: error.instancePath,
      expected,
      actual,
      message: `${name === undefined ? "Response body" : `Field ${name}`} should be ${indefiniteArticle(expected)} ${expected} but was ${actual === "null" ? "null" : `${indefiniteArticle(actual)} ${actual}`}`
    };
  }

  return {
    code: VIOLATION_CODES.SCHEMA_OTHER,
    path: error.instancePath,
    expected: error.keyword,
    actual: error.message ?? "schema violation",
    message: `Response does not satisfy the contract at ${error.instancePath || "response body"}`
  };
}

function capResult(violations: Violation[]): ValidationResult {
  return {
    passed: violations.length === 0,
    violations: violations.slice(0, MAX_VIOLATIONS),
    totalViolations: violations.length
  };
}

export function validateResponse(
  input: ValidateResponseInput,
  contractOrValidator: Contract | CompiledContract
): ValidationResult {
  try {
    const compiled = isCompiledContract(contractOrValidator)
      ? contractOrValidator
      : compileContract(contractOrValidator);
    if (compiled.compilationError || !Number.isFinite(compiled.expectedStatus) || !Number.isFinite(compiled.maxResponseMs)) {
      return capResult([schemaOther("The contract is invalid")]);
    }

    if (input.statusCode !== compiled.expectedStatus) {
      return capResult([
        {
          code: VIOLATION_CODES.STATUS_MISMATCH,
          path: "",
          expected: compiled.expectedStatus,
          actual: input.statusCode,
          message: `Expected status ${compiled.expectedStatus} but received ${input.statusCode}`
        }
      ]);
    }

    let body: unknown;
    try {
      body = JSON.parse(input.bodyText) as unknown;
    } catch {
      return capResult([invalidJson()]);
    }

    const violations: Violation[] = [];
    if (!compiled.validate(body)) {
      for (const error of compiled.validate.errors ?? []) {
        violations.push(mapSchemaError(error, body));
      }
    }

    if (input.responseMs > compiled.maxResponseMs) {
      violations.push({
        code: VIOLATION_CODES.SLOW_RESPONSE,
        path: "",
        expected: compiled.maxResponseMs,
        actual: input.responseMs,
        message: `Response took ${input.responseMs}ms, exceeding the ${compiled.maxResponseMs}ms limit`
      });
    }

    return capResult(violations);
  } catch {
    return capResult([schemaOther("The contract is invalid")]);
  }
}
