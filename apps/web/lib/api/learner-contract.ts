import Ajv from "ajv";
import contract from "./learner-contract.json";
import { ApiError } from "./errors";

type JsonObject = Record<string, unknown>;

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * AJV (JSON Schema Draft 7) evaluates `additionalProperties: false` independently inside each
 * branch of `allOf`, which rejects properties contributed by sibling branches (e.g.
 * `MeetRoomDetail` and `MeetRoomActionResponse` extending `MeetRoomSummary`). Flatten `allOf`
 * arrays of object schemas into a single merged object schema while preserving
 * `additionalProperties: false` on the merged result.
 */
function flattenAllOfSchemas(
  node: unknown,
  schemas: Record<string, unknown>,
  seenRefs: ReadonlySet<string> = new Set(),
): unknown {
  if (Array.isArray(node)) {
    return node.map((item) => flattenAllOfSchemas(item, schemas, seenRefs));
  }
  if (!isJsonObject(node)) return node;

  if (Array.isArray(node.allOf)) {
    const resolvedBranches: JsonObject[] = [];
    let canMerge = true;

    for (const branch of node.allOf) {
      let resolved: unknown = branch;
      if (isJsonObject(branch) && typeof branch.$ref === "string") {
        const prefix = "#/components/schemas/";
        if (branch.$ref.startsWith(prefix)) {
          const refName = branch.$ref.slice(prefix.length);
          const target = schemas[refName];
          if (!target || seenRefs.has(refName)) {
            canMerge = false;
            break;
          }
          const nextSeen = new Set(seenRefs);
          nextSeen.add(refName);
          resolved = flattenAllOfSchemas(target, schemas, nextSeen);
        } else {
          canMerge = false;
          break;
        }
      } else {
        resolved = flattenAllOfSchemas(branch, schemas, seenRefs);
      }

      if (
        !isJsonObject(resolved) ||
        (resolved.type !== undefined && resolved.type !== "object") ||
        resolved.anyOf !== undefined ||
        resolved.oneOf !== undefined ||
        resolved.allOf !== undefined
      ) {
        canMerge = false;
        break;
      }
      resolvedBranches.push(resolved);
    }

    if (canMerge && resolvedBranches.length > 0) {
      const mergedProperties: JsonObject = {};
      const requiredSet = new Set<string>();
      let disallowAdditional = false;
      let otherAdditional: unknown = undefined;

      const mergeSource = (src: JsonObject) => {
        if (isJsonObject(src.properties)) {
          for (const [propKey, propSchema] of Object.entries(src.properties)) {
            mergedProperties[propKey] = flattenAllOfSchemas(propSchema, schemas, seenRefs);
          }
        }
        if (Array.isArray(src.required)) {
          for (const req of src.required) {
            if (typeof req === "string") requiredSet.add(req);
          }
        }
        if (src.additionalProperties === false) {
          disallowAdditional = true;
        } else if (src.additionalProperties !== undefined) {
          otherAdditional = flattenAllOfSchemas(src.additionalProperties, schemas, seenRefs);
        }
      };

      for (const branch of resolvedBranches) {
        mergeSource(branch);
      }
      mergeSource(node);

      const merged: JsonObject = {};
      for (const [k, v] of Object.entries(node)) {
        if (k === "allOf" || k === "properties" || k === "required" || k === "additionalProperties" || k === "type") {
          continue;
        }
        merged[k] = flattenAllOfSchemas(v, schemas, seenRefs);
      }
      merged.type = "object";
      merged.properties = mergedProperties;
      if (requiredSet.size > 0) {
        merged.required = Array.from(requiredSet);
      }
      if (disallowAdditional) {
        merged.additionalProperties = false;
      } else if (otherAdditional !== undefined) {
        merged.additionalProperties = otherAdditional;
      }
      return merged;
    }
  }

  const out: JsonObject = {};
  for (const [k, v] of Object.entries(node)) {
    out[k] = flattenAllOfSchemas(v, schemas, seenRefs);
  }
  return out;
}

const flattenedComponents = flattenAllOfSchemas(
  contract.components,
  contract.components.schemas as Record<string, unknown>,
) as typeof contract.components;

// AJV compiles schemas with dynamic code generation. Defer compilation
// until a browser API request or a contract test uses a validator.
let validator: Ajv.Ajv | undefined;
function getValidator() {
  if (!validator) {
    validator = new Ajv({ allErrors: true, jsonPointers: true });
    validator.addSchema({ $id: "learner", components: flattenedComponents });
  }
  return validator;
}
const checks = new Map<string, Ajv.ValidateFunction>();

function operationFor(path: string, method: string) {
  const pathname = path.split("?")[0].replace(/\/+$/, "");
  const entry = Object.entries(contract.paths).find(([pattern]) =>
    new RegExp(`^${pattern.replace(/\{[^}]+\}/g, "[^/]+")}$`).test(pathname),
  );
  if (!entry) return null;
  const operations = entry[1] as Record<string, {
    requestBody?: { content?: { "application/json"?: { schema: object } } };
    responses: Record<string, { $ref?: string; content?: { "application/json"?: { schema: object } } }>;
  }>;
  return { key: `${method.toUpperCase()}:${entry[0]}`, operation: operations[method.toLowerCase()] };
}

function checkSchema(key: string, schema: object, value: unknown): boolean {
  let check = checks.get(key);
  if (!check) {
    const flattened = flattenAllOfSchemas(schema, contract.components.schemas as Record<string, unknown>);
    const local = JSON.stringify(flattened).replaceAll('"#/components/', '"learner#/components/');
    check = getValidator().compile(JSON.parse(local));
    checks.set(key, check);
  }
  return check(value) === true && keepsGradingPrivate(schema, value);
}

type Schema = {
  $ref?: string;
  properties?: Record<string, Schema>;
  items?: Schema;
  allOf?: Schema[];
  anyOf?: Schema[];
  oneOf?: Schema[];
};

/** Learner grading prose stays private even where the schema permits nullable strings. */
function keepsGradingPrivate(schema: Schema, value: unknown): boolean {
  if (schema.$ref) {
    const name = schema.$ref.split("/").at(-1) as keyof typeof contract.components.schemas;
    if (name === "AnswerResult" || name === "ReviewItem") {
      const result = value as { correct_answer: unknown; explanation: unknown };
      if (result.correct_answer !== null || result.explanation !== null) return false;
    }
    return keepsGradingPrivate(contract.components.schemas[name] as Schema, value);
  }
  if (schema.allOf && !schema.allOf.every((child) => keepsGradingPrivate(child, value))) return false;
  if (schema.items && Array.isArray(value)) return value.every((item) => keepsGradingPrivate(schema.items!, item));
  if (schema.properties && typeof value === "object" && value !== null) {
    const record = value as Record<string, unknown>;
    return Object.entries(schema.properties).every(([key, child]) => !(key in record) || keepsGradingPrivate(child, record[key]));
  }
  return (schema.anyOf ?? schema.oneOf ?? []).every((child) => value === null || keepsGradingPrivate(child, value));
}

export function checkLearnerRequest(path: string, init?: RequestInit): void {
  const found = operationFor(path, init?.method ?? "GET");
  const schema = found?.operation?.requestBody?.content?.["application/json"]?.schema;
  if (!schema) return;
  let value: unknown;
  try { value = typeof init?.body === "string" ? JSON.parse(init.body) : undefined; } catch { /* Rejected below. */ }
  if (!checkSchema(`${found.key}:request`, schema, value)) {
    throw new ApiError(422, "invalid_request", "Dữ liệu gửi đi không hợp lệ. Vui lòng kiểm tra lại các ô nhập.");
  }
}

export function matchesLearnerSchema(name: keyof typeof contract.components.schemas, value: unknown): boolean {
  let check = checks.get(name);
  if (!check) {
    check = getValidator().compile({ $ref: `learner#/components/schemas/${name}` });
    checks.set(name, check);
  }
  return check(value) === true && keepsGradingPrivate({ $ref: `#/components/schemas/${name}` }, value);
}

/** Validate transport data before the UI's display and URL sanitizers run. */
export function checkLearnerResponse(path: string, method: string, status: number, value: unknown): void {
  const found = operationFor(path, method);
  if (!found) return;
  const response = found.operation?.responses[String(status)];
  const resolved = response?.$ref
    ? contract.components.responses[response.$ref.split("/").at(-1) as keyof typeof contract.components.responses]
    : response;
  const schema = resolved?.content?.["application/json"]?.schema;
  if (!schema) return;
  if (!checkSchema(`${found.key}:${status}`, schema, value)) throw new ApiError(status, "invalid_response", "Dữ liệu từ máy chủ không đúng hợp đồng. Vui lòng thử lại sau.");
}
