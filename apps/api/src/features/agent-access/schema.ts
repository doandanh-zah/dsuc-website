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
  oneOf?: JsonSchema[];
  [key: string]: unknown;
}

const bad = (field: string, message: string): never => {
  throw new AdminInputError(422, "invalid_field", message, field);
};
const typeOf = (v: unknown) =>
  v === null ? "null" : Array.isArray(v) ? "array" : Number.isInteger(v) ? "integer" : typeof v;

export function validate(schema: JsonSchema, value: unknown, path: string, depth = 0): void {
  if (depth > 12) bad(path || "arguments", "Too deeply nested");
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
