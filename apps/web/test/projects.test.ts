import { afterEach, describe, expect, it, vi } from "vitest";
import { mockFetch } from "@/lib/api/mock";
import { parseMemberDetail, parseProjects } from "@/lib/members/directory";
import {
  formFromProject,
  inputFromForm,
  isHttpsUrl,
  moveProject,
  orderPatches,
  projectMeta,
  splitTags,
  validateProject,
  type Project,
} from "@/lib/profile/projects";

afterEach(() => vi.unstubAllGlobals());

const p = (id: string, sort_order: number): Project => ({
  id,
  title: id,
  result: null,
  description: null,
  image_url: null,
  tags: [],
  repo_url: null,
  demo_url: null,
  sort_order,
});

describe("project form", () => {
  it("requires a title and https links", () => {
    const f = { ...formFromProject(null), demo_url: "dsuc-multisig", repo_url: "http://github.com/a" };
    const e = validateProject(f);
    expect(e.title).toBeDefined();
    expect(e.demo_url).toBe("Link phải bắt đầu bằng https:// và không chứa thông tin đăng nhập.");
    expect(e.repo_url).toBeDefined();
    expect(validateProject({ ...f, title: "Ví nhóm", demo_url: "https://x.dev", repo_url: "" })).toEqual({});
  });

  it("limits description length and tag count", () => {
    const base = { ...formFromProject(null), title: "A" };
    expect(validateProject({ ...base, description: "ữ".repeat(160) }).description).toBeUndefined();
    expect(validateProject({ ...base, description: "a".repeat(161) }).description).toBeDefined();
    expect(validateProject({ ...base, tags: "a,b,c,d,e,f,g" }).tags).toBeDefined();
  });

  it("splits, trims and de-duplicates tags", () => {
    expect(splitTags(" Anchor, next.js ,, anchor ,Next.JS")).toEqual(["Anchor", "next.js"]);
  });

  it("round-trips a project and cleans empty fields", () => {
    const project = { ...p("x", 1), title: "Ví", result: "Giải 2", tags: ["Anchor", "Next.js"] };
    expect(inputFromForm(formFromProject(project))).toEqual({
      title: "Ví",
      result: "Giải 2",
      description: null,
      image_url: null,
      tags: ["Anchor", "Next.js"],
      repo_url: null,
      demo_url: null,
    });
    expect(projectMeta(project)).toBe("Giải 2 · Anchor, Next.js");
  });

  it("checks https URLs", () => {
    expect([isHttpsUrl("https://a.dev"), isHttpsUrl("https://localhost"), isHttpsUrl("javascript:alert(1)")]).toEqual([true, true, false]);
  });
});

describe("reorder", () => {
  it("moves a row and patches only rows whose order changed", () => {
    const rows = [p("a", 1), p("b", 2), p("c", 3), p("d", 4)];
    const next = moveProject(rows, 3, 1);
    expect(next.map((r) => r.id)).toEqual(["a", "d", "b", "c"]);
    expect(orderPatches(rows, next)).toEqual([
      { id: "d", sort_order: 2 },
      { id: "b", sort_order: 3 },
      { id: "c", sort_order: 4 },
    ]);
  });
});

describe("mock /me/projects", () => {
  const me = { did: "did:privy:x" };
  function storage(initial: Record<string, string> = {}) {
    const store = new Map(Object.entries(initial));
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
    });
    return store;
  }

  it("creates, updates, reorders and deletes", async () => {
    storage();
    await expect(mockFetch("/me/projects", undefined, null)).rejects.toMatchObject({ status: 401 });
    const a = (await mockFetch("/me/projects", { method: "POST", body: JSON.stringify({ title: "A", tags: [], sort_order: 1 }) }, me)) as { id: string };
    const b = (await mockFetch("/me/projects", { method: "POST", body: JSON.stringify({ title: "B", tags: [], sort_order: 2 }) }, me)) as { id: string };
    await mockFetch(`/me/projects/${b.id}`, { method: "PATCH", body: JSON.stringify({ sort_order: 1 }) }, me);
    await mockFetch(`/me/projects/${a.id}`, { method: "PATCH", body: JSON.stringify({ sort_order: 2, title: "A2" }) }, me);
    expect(parseProjects(await mockFetch("/me/projects", undefined, me)).map((r) => r.title)).toEqual(["B", "A2"]);
    await mockFetch(`/me/projects/${a.id}`, { method: "DELETE" }, me);
    expect(parseProjects(await mockFetch("/me/projects", undefined, me)).map((r) => r.title)).toEqual(["B"]);
  });

  it("shows the user's own projects on their public profile", async () => {
    storage({
      "dsuc.mockMe": JSON.stringify({ handle: "anhduong", role: "member" }),
      "dsuc.mockProjects": JSON.stringify([{ id: "x", title: "Của tôi", sort_order: 1 }]),
    });
    const detail = parseMemberDetail(await mockFetch("/members/anhduong", undefined, me));
    expect(detail?.projects.map((r) => r.title)).toEqual(["Của tôi"]);
    const other = parseMemberDetail(await mockFetch("/members/thuha", undefined, me));
    expect(other?.projects.map((r) => r.title)).not.toContain("Của tôi");
  });
});
