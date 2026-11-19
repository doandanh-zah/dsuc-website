import fs from "node:fs";
import { fileURLToPath } from "node:url";
import yaml from "js-yaml";

const root = new URL("../", import.meta.url);
const contract = yaml.load(fs.readFileSync(new URL("../../contracts/openapi.yaml", root), "utf8"));
const schemas = {};
const responses = {};
function collect(value) {
  if (!value || typeof value !== "object") return;
  if (value.$ref?.startsWith("#/components/")) {
    const group = value.$ref.split("/")[2];
    const name = value.$ref.split("/").at(-1);
    const target = group === "schemas" ? schemas : group === "responses" ? responses : null;
    if (target && !target[name]) {
      target[name] = contract.components[group][name];
      collect(target[name]);
    }
  }
  Object.values(value).forEach(collect);
}
const paths = Object.fromEntries(Object.entries(contract.paths).filter(([path]) => !path.startsWith("/admin/") && path !== "/health"));
collect(paths);
function type(schema) {
  if (schema.$ref) return schema.$ref.split("/").at(-1);
  if (schema.enum) return schema.enum.map((v) => JSON.stringify(v)).join(" | ");
  if (schema.anyOf || schema.oneOf) return (schema.anyOf ?? schema.oneOf).map(type).join(" | ");
  if (schema.type === "array") return `Array<${type(schema.items)}>`;
  if (schema.type === "object") {
    if (!schema.properties) return `Record<string, ${typeof schema.additionalProperties === "object" ? type(schema.additionalProperties) : "unknown"}>`;
    return `{ ${Object.entries(schema.properties).map(([key, value]) => `${key}${schema.required?.includes(key) ? "" : "?"}: ${type(value)};`).join(" ")} }`;
  }
  return { integer: "number", number: "number", boolean: "boolean", string: "string", null: "null" }[schema.type] ?? "unknown";
}
const output = {
  "lib/api/learner-contract.json": JSON.stringify({ components: { schemas, responses }, paths }) + "\n",
  "lib/api/learner-types.ts": "// Synced from contracts/openapi.yaml by scripts/sync-learner-contract.mjs.\n\n" + Object.entries(schemas).map(([name, value]) => `export type ${name} = ${type(value)};`).join("\n\n") + "\n",
};
for (const [path, content] of Object.entries(output)) {
  const target = new URL(path, root);
  if (process.argv.includes("--check")) {
    if (fs.readFileSync(target, "utf8") !== content) throw new Error(`Contract snapshot is stale: ${fileURLToPath(target)}`);
  } else fs.writeFileSync(target, content);
}
