import Ajv from "ajv";
import contract from "./learner-contract.json";
import { ApiError } from "./errors";

const validator = new Ajv({ allErrors: true, jsonPointers: true });
validator.addSchema({ $id: "learner", components: contract.components });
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
    const local = JSON.stringify(schema).replaceAll('"#/components/', '"learner#/components/');
    check = validator.compile(JSON.parse(local));
    checks.set(key, check);
  }
  return check(value) === true && keepsGradingPrivate(schema, value);
}

type Schema = {
  $ref?: string;
  properties?: Record<string, Schema>;
  items?: Schema;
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
    check = validator.compile({ $ref: `learner#/components/schemas/${name}` });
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
