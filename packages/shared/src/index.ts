export const SERVICE_NAME = "api-contract-checker";

export const VIOLATION_CODES = {
  STATUS_MISMATCH: "STATUS_MISMATCH",
  INVALID_JSON: "INVALID_JSON",
  MISSING_FIELD: "MISSING_FIELD",
  TYPE_MISMATCH: "TYPE_MISMATCH",
  SCHEMA_OTHER: "SCHEMA_OTHER",
  SLOW_RESPONSE: "SLOW_RESPONSE"
} as const;

export type ViolationCode = (typeof VIOLATION_CODES)[keyof typeof VIOLATION_CODES];

export type JsonValue =
  | null
  | boolean
  | number
  | string
  | JsonValue[]
  | { [key: string]: JsonValue };

export type JsonSchema = Record<string, unknown>;

export type InferredFieldType = "string" | "number" | "boolean" | "object" | "array";

export interface InferredField {
  path: string;
  type?: InferredFieldType;
}

export interface InferredSchema {
  schema: JsonSchema;
  fields: InferredField[];
}

export interface ValidateResponseInput {
  statusCode: number;
  bodyText: string;
  responseMs: number;
}

export interface Contract {
  expectedStatus: number;
  maxResponseMs: number;
  jsonSchema: JsonSchema;
}

export interface Violation {
  code: ViolationCode;
  path: string;
  expected: unknown;
  actual: unknown;
  message: string;
}

export interface ValidationResult {
  passed: boolean;
  violations: Violation[];
  totalViolations: number;
}

export type MonitorState = "UP" | "PENDING" | "DOWN" | "PAUSED";

export interface IncidentCounters {
  consecutiveFailures: number;
  consecutivePasses: number;
}

export interface IncidentThresholds {
  failThreshold: number;
  recoverThreshold: number;
}

export type IncidentAction = "NONE" | "OPEN" | "RESOLVE";

export interface IncidentTransition {
  state: MonitorState;
  counters: IncidentCounters;
  action: IncidentAction;
}
