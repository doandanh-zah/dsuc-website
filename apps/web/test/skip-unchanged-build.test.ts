import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const script = fileURLToPath(new URL("../scripts/skip-unchanged-build.mjs", import.meta.url));
let root: string;
let repo: string;
let base: string;

function git(...args: string[]): string {
  const result = spawnSync("git", args, { cwd: repo, encoding: "utf8" });
  if (result.status !== 0) throw new Error(result.stderr);
  return result.stdout.trim();
}
function write(path: string, content = "changed") {
  const target = join(repo, path);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, content);
}
function commit(): string {
  git("add", "-A");
  git("-c", "user.name=doandanh-zah", "-c", "user.email=253045264+doandanh-zah@users.noreply.github.com", "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", "commit", "-qm", "Update build fixture");
  return git("rev-parse", "HEAD");
}
function run(overrides: Record<string, string | undefined> = {}, cwd = join(repo, "apps/web")) {
  const result = spawnSync(process.execPath, [script], {
    cwd, encoding: "utf8",
    env: { ...process.env, VERCEL_PROJECT_ID: "prj_PrhQRt0opE9pgX05OqcWpRbpDR42", VERCEL_GIT_PREVIOUS_SHA: base, DSUC_WEB_ACTIVE_SHA: base, VERCEL_GIT_COMMIT_SHA: git("rev-parse", "HEAD"), DSUC_WEB_FORCE_BUILD: "", ...overrides },
  });
  expect(result.error).toBeUndefined();
  expect(result.stderr).toBe("");
  return result;
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "web-build-fixture-"));
  repo = join(root, "repo"); mkdirSync(repo);
  git("init", "-q");
  write("apps/web/app/page.tsx", "original frontend");
  write("apps/api/src/app.ts", "original backend");
  base = commit();
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("staging ignored build step", () => {
  it.each(["apps/api/src/app.ts", "apps/api/src/migrations/002.sql", "docs/status.md", "README.md", "apps/api/src/a file\nwith spaces.ts"])("skips implementation/docs-only changes: %s", (path) => {
    write(path); commit();
    expect(run().status).toBe(0);
    expect(run({}, repo).status).toBe(0);
  });

  it.each(["apps/web/app/page.tsx", "apps/web/next.config.ts", "apps/web/vercel.staging.json", "pnpm-lock.yaml", "pnpm-workspace.yaml", "package.json", ".nvmrc", ".npmrc", "vercel.json", ".vercelignore", ".github/workflows/web.yml", "scripts/install-hooks.sh", "packages/shared/index.ts", "contracts/openapi.yaml", "apps/api/package.json", "apps/api/pnpm-lock.yaml", "apps/api/.npmrc", "apps/api/scripts/prepare.mjs", "apps/api/patches/shared.patch"])("builds when an input or unknown path changes: %s", (path) => {
    write(path); commit();
    expect(run().status).toBe(1);
  });

  it("compares the full range after frontend and then backend commits", () => {
    write("apps/web/app/page.tsx"); commit();
    write("apps/api/src/app.ts"); commit();
    expect(run().status).toBe(1);
  });

  it("builds if the active alias is older than the last successful frontend build", () => {
    write("apps/web/app/page.tsx"); const previous = commit();
    write("docs/status.md"); commit();
    expect(run({ VERCEL_GIT_PREVIOUS_SHA: previous }).status).toBe(1);
    expect(run({ VERCEL_GIT_PREVIOUS_SHA: previous, DSUC_WEB_ACTIVE_SHA: previous }).status).toBe(0);
  });

  it.each(["VERCEL_GIT_PREVIOUS_SHA", "DSUC_WEB_ACTIVE_SHA", "VERCEL_GIT_COMMIT_SHA"])("builds with absent, invalid or unavailable %s", (name) => {
    for (const value of [undefined, "", "HEAD^", "-bad", "0".repeat(40)]) expect(run({ [name]: value }).status).toBe(1);
  });

  it("builds if a baseline is a tree, the wrong branch, or the checkout differs", () => {
    expect(run({ VERCEL_GIT_PREVIOUS_SHA: git("rev-parse", "HEAD^{tree}") }).status).toBe(1);
    write("apps/api/src/app.ts"); const newer = commit();
    git("checkout", "--detach", base);
    expect(run({ VERCEL_GIT_PREVIOUS_SHA: newer }).status).toBe(1);
    expect(run({ VERCEL_GIT_COMMIT_SHA: newer }).status).toBe(1);
  });

  it("detects frontend files renamed into a skipped directory", () => {
    mkdirSync(join(repo, "docs"));
    renameSync(join(repo, "apps/web/app/page.tsx"), join(repo, "docs/page.tsx"));
    commit(); expect(run().status).toBe(1);
  });

  it("builds in a real shallow clone even when both baselines are present", () => {
    write("apps/api/src/app.ts"); commit();
    const shallow = join(root, "shallow");
    git("clone", "-q", "--depth=2", pathToFileURL(repo).href, shallow);
    repo = shallow;
    expect(git("cat-file", "-t", base)).toBe("commit");
    const result = run();
    expect(result.status).toBe(1); expect(result.stdout).toContain("shallow");
  });

  it("builds outside the intended project, on explicit rebuilds and on Git failure", () => {
    expect(run({ VERCEL_PROJECT_ID: "production-project" }).status).toBe(1);
    expect(run({ VERCEL_PROJECT_ID: undefined }).status).toBe(1);
    expect(run({ DSUC_WEB_FORCE_BUILD: "1" }).status).toBe(1);
    expect(run({}, root).status).toBe(1);
  });

  it("provides an opt-in staging config without an automatically applied config", () => {
    const config = JSON.parse(readFileSync(new URL("../vercel.staging.json", import.meta.url), "utf8"));
    expect(config.ignoreCommand).toBe("node scripts/skip-unchanged-build.mjs");
    expect(existsSync(new URL("../vercel.json", import.meta.url))).toBe(false);
  });
});
