import { spawnSync } from "node:child_process";

// Exit 0 skips the build; exit 1 builds. This script runs before dependencies install.
// DSUC_WEB_ACTIVE_SHA must identify the operator-verified, currently serving alias.
// A previous successful deployment alone may be newer than that alias.
const STAGING_PROJECT = "prj_PrhQRt0opE9pgX05OqcWpRbpDR42";
const shaPattern = /^[a-f0-9]{40}$/i;

function git(cwd, ...args) {
  const result = spawnSync("git", args, {
    cwd, encoding: "utf8", timeout: 10_000, maxBuffer: 4 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.status !== 0) throw new Error("Git state could not be verified");
  return result.stdout;
}

function affectsBuild(path) {
  if (path.startsWith("docs/")) return false;
  if (!path.includes("/") && path.endsWith(".md")) return false;
  if (!path.startsWith("apps/api/")) return true;

  // Workspace installation still depends on backend manifests and install scripts.
  const filename = path.split("/").at(-1);
  return filename === "package.json" || filename.includes("lock") ||
    filename === ".npmrc" || filename.startsWith(".pnpmfile") ||
    filename.startsWith(".yarnrc") || filename.endsWith(".patch") ||
    path.startsWith("apps/api/scripts/") || path.startsWith("apps/api/patches/");
}

function decide() {
  if (process.env.VERCEL_PROJECT_ID !== STAGING_PROJECT) return "Project is outside the staging scope";
  if (process.env.DSUC_WEB_FORCE_BUILD === "1") return "An explicit rebuild was requested";

  const previous = process.env.VERCEL_GIT_PREVIOUS_SHA;
  const active = process.env.DSUC_WEB_ACTIVE_SHA;
  const current = process.env.VERCEL_GIT_COMMIT_SHA;
  if (![previous, active, current].every((sha) => typeof sha === "string" && shaPattern.test(sha))) {
    return "A verified full previous, active-alias or current SHA is missing";
  }

  const root = git(process.cwd(), "rev-parse", "--show-toplevel").trim();
  if (git(root, "rev-parse", "--is-shallow-repository").trim() !== "false") return "The checkout is shallow";
  const head = git(root, "rev-parse", "HEAD").trim();
  if (head.toLowerCase() !== current.toLowerCase()) return "The checkout does not match the requested commit";

  for (const base of new Set([previous, active])) {
    if (git(root, "cat-file", "-t", base).trim() !== "commit") return "A baseline is not a commit";
    git(root, "merge-base", "--is-ancestor", base, head);
    const paths = git(root, "diff", "--name-only", "--no-renames", "-z", base, head, "--").split("\0").filter(Boolean);
    if (paths.some(affectsBuild)) return "Frontend, dependency or other build inputs changed";
  }
  return null;
}

try {
  const reason = decide();
  console.log(reason ? `Build: ${reason}.` : "Skip: only backend implementation or documentation changed against both verified baselines.");
  process.exitCode = reason ? 1 : 0;
} catch {
  console.log("Build: Git history or the changed-file list could not be verified.");
  process.exitCode = 1;
}
