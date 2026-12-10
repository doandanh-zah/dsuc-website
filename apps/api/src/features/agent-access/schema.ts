import { AdminInputError } from "../admin-users/common.ts";

/** The JSON Schema subset the MCP tool inputs use; also enforced server-side. */
export interface JsonSchema {
  type?: string | string[];
  description?: string;
  enum?: unknown[];
  properties?: Record<string, JsonSchema>;
  required?: string[];
  additionalProperties?: boolean;
  items?: JsonSchema;
  minLength?: number; maxLength?: number;
  minItems?: number; maxItems?: number;
  minimum?: number; maximum?: number;
  pattern?: string;
  anyOf?: JsonSchema[];
  oneOf?: JsonSchema[];
  [key: string]: unknown;
}

const bad = (field: string, message: string): never => {
  throw new AdminInputError(422, "invalid_field", message, field);
};
const typeOf = (v: unknown) =>
  v === null ? "null" : Array.isArray(v) ? "array" : Number.isInteger(v) ? "integer" : typeof v;

function tryValidate(schema: JsonSchema, value: unknown, path: string, depth: number): AdminInputError | null {
  try {
    validate(schema, value, path, depth);
    return null;
  } catch (e) {
    if (e instanceof AdminInputError) return e;
    throw e;
  }
}

function pickBestBranchError(
  branches: JsonSchema[],
  errors: AdminInputError[],
  value: unknown,
  path: string,
): AdminInputError {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const disc = (value as Record<string, unknown>).type;
    if (disc !== undefined) {
      const idx = branches.findIndex(
        (b) => Array.isArray(b.properties?.type?.enum) && b.properties!.type!.enum!.includes(disc),
      );
      if (idx >= 0 && errors[idx]) return errors[idx]!;
    }
  }
  // Prefer an error deeper than the current path (e.g. a specific missing/invalid child field)
  const deeper = errors.find((e) => e.field && e.field !== path && e.field.startsWith(path ? `${path}.` : ""));
  return deeper ?? errors[0] ?? new AdminInputError(422, "invalid_field", "Value does not match any allowed schema", path || "arguments");
}

export function validate(schema: JsonSchema, value: unknown, path: string, depth = 0): void {
  if (depth > 12) bad(path || "arguments", "Too deeply nested");
  if (schema.anyOf && schema.anyOf.length > 0) {
    const errors: AdminInputError[] = [];
    for (const branch of schema.anyOf) {
      const err = tryValidate(branch, value, path, depth + 1);
      if (!err) {
        errors.length = 0;
        break;
      }
      errors.push(err);
    }
    if (errors.length === schema.anyOf.length) {
      throw pickBestBranchError(schema.anyOf, errors, value, path);
    }
  }
  if (schema.oneOf && schema.oneOf.length > 0) {
    let matched = 0;
    const errors: AdminInputError[] = [];
    for (const branch of schema.oneOf) {
      const err = tryValidate(branch, value, path, depth + 1);
      if (!err) matched++;
      else errors.push(err);
    }
    if (matched === 0) {
      throw pickBestBranchError(schema.oneOf, errors, value, path);
    }
    if (matched > 1) {
      bad(path || "arguments", "Value matches multiple schemas where exactly one is required");
    }
  }
  const types = schema.type === undefined ? null : Array.isArray(schema.type) ? schema.type : [schema.type];
  if (types) {
    const actual = typeOf(value);
    if (!types.includes(actual) && !(actual === "integer" && types.includes("number")))
      bad(path || "arguments", `Expected ${types.join(" or ")}`);
  }
  if (schema.enum && !schema.enum.includes(value)) bad(path, `Must be one of ${schema.enum.join(", ")}`);
  if (typeof value === "string") {
    if (schema.minLength !== undefined && [...value].length < schema.minLength) bad(path, "Too short");
    if (schema.maxLength !== undefined && [...value].length > schema.maxLength) bad(path, "Too long");
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) bad(path, "Invalid format");
  }
  if (typeof value === "number") {
    if (schema.minimum !== undefined && value < schema.minimum) bad(path, "Too small");
    if (schema.maximum !== undefined && value > schema.maximum) bad(path, "Too large");
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) bad(path, "Too few items");
    if (schema.maxItems !== undefined && value.length > schema.maxItems) bad(path, "Too many items");
    if (schema.items) value.forEach((item, i) => validate(schema.items!, item, `${path}[${i}]`, depth + 1));
  }
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const row = value as Record<string, unknown>;
    for (const key of schema.required ?? []) if (!Object.hasOwn(row, key)) bad(path ? `${path}.${key}` : key, "Required");
    for (const [key, item] of Object.entries(row)) {
      const child = schema.properties?.[key];
      const at = path ? `${path}.${key}` : key;
      if (child) validate(child, item, at, depth + 1);
      else if (schema.additionalProperties === false) bad(at, "Unknown field");
    }
  }
}
