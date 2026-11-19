import { expect, type Page, type Response, type TestInfo } from "@playwright/test";
import { matchesLearnerSchema } from "../../lib/api/learner-contract";
import { consistentBootstrap, permitsApiRequest, readStagingSettings } from "./settings.cjs";

export type Staging = ReturnType<typeof readStagingSettings>;
type SchemaName = Parameters<typeof matchesLearnerSchema>[0];
type Schema = SchemaName | readonly [SchemaName];

export function apiPath(staging: Staging, raw: string): string | null {
  const base = new URL(`${staging.apiURL}/`);
  const url = new URL(raw);
  if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) return null;
  return `/${url.pathname.slice(base.pathname.length)}`;
}

export async function protectRequests(page: Page, staging: Staging, options: { submitTestId?: string; allowBootstrap?: boolean } = {}) {
  let attemptId: string | undefined;
  const blocked: string[] = [];
  const errors: string[] = [];
  page.on("pageerror", () => errors.push("pageerror"));
  await page.context().route("**/*", async (route) => {
    const request = route.request();
    const path = apiPath(staging, request.url());
    const url = new URL(request.url());
    const internalFixture = url.pathname.startsWith("/__test/") || url.pathname.startsWith("/api/mock");
    const unsafeApi = path !== null && !permitsApiRequest(request.method(), path, { ...options, attemptId });
    const unsafeWebWrite = url.origin === new URL(staging.feURL!).origin &&
      !["GET", "HEAD", "OPTIONS"].includes(request.method());
    if (internalFixture || unsafeApi || unsafeWebWrite) {
      blocked.push("Unexpected mutation, fixture or admin request");
      await route.abort("blockedbyclient");
      return;
    }
    await route.continue();
  });
  return {
    allowAttempt(id: string) { attemptId = id; },
    assertPolicyClean() {
      expect(blocked, "No request may escape the staging write policy").toHaveLength(0);
    },
    pageErrorCount() { return errors.length; },
    assertClean() {
      expect(blocked, "No request may escape the staging write policy").toHaveLength(0);
      expect(errors, "The rendered flow must have no uncaught browser errors").toHaveLength(0);
    },
  };
}

export function waitForApi(page: Page, staging: Staging, path: string, method = "GET") {
  return page.waitForResponse((response) =>
    apiPath(staging, response.url()) === path && response.request().method() === method,
  );
}

export async function jsonResponse(response: Response, schema: Schema, status = 200) {
  expect(response.status(), `${schema}: HTTP status`).toBe(status);
  expect(response.headers()["content-type"] || "", `${schema}: JSON content type`).toMatch(/^application\/json\b/i);
  expect(await response.finished(), `${schema}: browser must be able to finish the CORS response`).toBeNull();
  const body: unknown = await response.json().catch(() => null);
  const valid = typeof schema === "string" ? matchesLearnerSchema(schema, body) :
    Array.isArray(body) && body.every((item) => matchesLearnerSchema(schema[0], item));
  expect(valid, `${schema}: response must match the contract`).toBe(true);
  return body as Record<string, unknown>;
}

export async function bootstrap(response: Response, staging: Staging) {
  const body = await jsonResponse(response, "AuthSession");
  const headers = await response.request().allHeaders();
  expect(Boolean(headers.authorization?.startsWith("Bearer ")), "App bootstrap must use its real session Bearer header").toBe(true);
  expect(response.request().postData() === null || response.request().postData() === "", "Bootstrap must not send client identity or permission fields").toBe(true);
  expect(headers.origin === staging.feURL, "Bootstrap must originate from the declared staging FE").toBe(true);
  expect(response.headers()["access-control-allow-origin"] === staging.feURL, "Bootstrap response must allow the exact FE origin").toBe(true);
  expect(consistentBootstrap(body, staging.auth!.userId), "Bootstrap must identify the dedicated active account and derive isAdmin from role and position").toBe(true);
  const user = body.user as Record<string, unknown>;
  return { role: user.role, position: user.position, isAdmin: body.isAdmin };
}

export async function navigate(page: Page, staging: Staging, href: string, path: string, schema: Schema) {
  const session = waitForApi(page, staging, "/auth/session", "POST");
  const data = waitForApi(page, staging, path);
  await page.goto(href);
  await bootstrap(await session, staging);
  return jsonResponse(await data, schema);
}

export async function screenshot(page: Page, info: TestInfo, name: string) {
  await page.screenshot({ path: info.outputPath(`${name}-${info.project.name}.png`), fullPage: true });
}
