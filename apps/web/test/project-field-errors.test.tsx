// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { ApiError } from "@/lib/api/client";
import { ProjectDrawer } from "@/components/profile/project-drawer";
import { formFromProject, inputFromForm, isHttpsUrl, isProjectUrl, projectErrorField, validateProject, type Project, type ProjectForm, type ProjectInput } from "@/lib/profile/projects";

const project: Project = { id: "p1", title: "Project", result: null, description: null, image_url: "https://images.example.test/project.png", tags: [], repo_url: null, demo_url: null, sort_order: 1 };
let host: HTMLDivElement;
let root: Root;
let save: Mock<(input: ProjectInput) => Promise<void>>;
function field(label: string) {
  const id = Array.from(host.querySelectorAll("label")).find((el) => el.textContent === label)?.htmlFor;
  return document.getElementById(id!) as HTMLInputElement;
}
async function change(label: string, value: string) {
  await act(async () => {
    const el = field(label);
    const prototype = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function submit() { await act(async () => { host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); }); }
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => window.setTimeout(() => callback(0), 0));
  host = document.createElement("div"); document.body.append(host); root = createRoot(host); save = vi.fn<(input: ProjectInput) => Promise<void>>();
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });
const labels: Record<Exclude<keyof ProjectForm, "image_url">, string> = { title: "Tên dự án", result: "Kết quả / nhãn (không bắt buộc)", description: "Mô tả ngắn", tags: "Tag", repo_url: "Link mã nguồn (không bắt buộc)", demo_url: "Link demo (không bắt buộc)" };
const changed: Record<Exclude<keyof ProjectForm, "image_url">, string> = { title: "Corrected project", result: "Winner", description: "Description", tags: "Rust", repo_url: "https://example.test/repo", demo_url: "https://example.test/demo" };
describe("project server validation errors", () => {
  for (const status of [409, 422]) for (const key of Object.keys(labels) as (keyof typeof labels)[]) {
    it(`${status} ${key}: renders and focuses its error, blocks repeat submission, then allows correction`, async () => {
      save.mockRejectedValueOnce(new ApiError(status, "invalid_field", "Kiểm tra ô này.", key));
      await act(async () => root.render(<ProjectDrawer project={project} onClose={vi.fn()} onDelete={vi.fn()} onSave={save} />));
      await change(labels.title, "Edited project"); await submit();
      const input = field(labels[key]);
      expect(input.getAttribute("aria-invalid")).toBe("true");
      expect(document.getElementById(input.getAttribute("aria-describedby")!)?.textContent).toBe("Kiểm tra ô này.");
      await vi.waitFor(() => expect(document.activeElement).toBe(input));
      await submit(); expect(save).toHaveBeenCalledTimes(1);
      await change(labels[key], changed[key]);
      expect(input.hasAttribute("aria-invalid")).toBe(false);
      save.mockResolvedValueOnce(undefined); await submit(); expect(save).toHaveBeenCalledTimes(2);
    });
  }
  it.each([409, 422])("%i image_url: describes and focuses the image control, and clears its error on removal", async (status) => {
    save.mockRejectedValueOnce(new ApiError(status, "invalid_field", "Kiểm tra ảnh.", "image_url"));
    await act(async () => root.render(<ProjectDrawer project={project} onClose={vi.fn()} onDelete={vi.fn()} onSave={save} />));
    await change(labels.title, "Edited project"); await submit();
    const upload = Array.from(host.querySelectorAll("button")).find((b) => b.textContent === "Đổi ảnh")!;
    expect(upload.getAttribute("aria-invalid")).toBe("true");
    expect(document.getElementById(upload.getAttribute("aria-describedby")!)?.textContent).toBe("Kiểm tra ảnh.");
    await vi.waitFor(() => expect(document.activeElement).toBe(upload));
    await act(async () => Array.from(host.querySelectorAll("button")).find((b) => b.textContent === "Gỡ ảnh")!.click());
    expect(upload.hasAttribute("aria-invalid")).toBe(false);
  });
  it.each(["sort_order", "user_id", "__proto__", "constructor", "", null, undefined, 42, {}])("keeps unsupported/malformed field %j at form level", async (errorField) => {
    save.mockRejectedValueOnce(Object.assign(new ApiError(422, "invalid_field", "Kiểm tra dữ liệu."), { field: errorField }));
    await act(async () => root.render(<ProjectDrawer project={project} onClose={vi.fn()} onDelete={vi.fn()} onSave={save} />));
    await change(labels.title, "Edited project"); await submit();
    expect(host.querySelector('[aria-invalid="true"]')).toBeNull();
    expect(host.querySelector('[role="alert"]')?.textContent).toBe("Chưa lưu được: Kiểm tra dữ liệu.");
  });
  it("blocks credential-bearing URLs before calling save and focuses the URL control", async () => {
    await act(async () => root.render(<ProjectDrawer project={project} onClose={vi.fn()} onDelete={vi.fn()} onSave={save} />));
    await change(labels.repo_url, "https://u:p@example.test/repo"); await submit();
    expect(save).not.toHaveBeenCalled();
    expect(field(labels.repo_url).getAttribute("aria-invalid")).toBe("true");
    await vi.waitFor(() => expect(document.activeElement).toBe(field(labels.repo_url)));
  });
  it("keeps permission errors global even if they carry an editable field", async () => {
    save.mockRejectedValueOnce(new ApiError(403, "forbidden", "Không đủ quyền.", "title"));
    await act(async () => root.render(<ProjectDrawer project={project} onClose={vi.fn()} onDelete={vi.fn()} onSave={save} />));
    await change(labels.title, "Edited project"); await submit();
    expect(host.querySelector('[aria-invalid="true"]')).toBeNull();
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("Không đủ quyền.");
  });
});
describe("project URL policy", () => {
  it("rejects credentials on image, repository and demo links before saving", () => {
    const form = { ...formFromProject(null), title: "Project", image_url: "https://u:p@example.test/image.png", repo_url: "https://u@example.test/repo", demo_url: "https://:p@example.test/demo" };
    expect(Object.keys(validateProject(form)).sort()).toEqual(["demo_url", "image_url", "repo_url"]);
  });
  it("accepts HTTP(S) images and HTTPS repo/demo with no additional hostname restriction", () => {
    const form = { ...formFromProject(null), title: "Project", image_url: "http://localhost/image.png", repo_url: "https://localhost/repo", demo_url: "https://127.0.0.1/demo" };
    expect(validateProject(form)).toEqual({});
    expect(isProjectUrl("https://[::1]/image.png")).toBe(true);
    expect(isProjectUrl("data:image/png;base64,abc")).toBe(false);
    expect(isHttpsUrl("http://example.test/repo")).toBe(false);
    expect(inputFromForm({ ...form, image_url: "", result: "", description: "", repo_url: "", demo_url: "" })).toMatchObject({ image_url: null, result: null, description: null, repo_url: null, demo_url: null, tags: [] });
  });
  it("does not map non-string or inherited fields to controls", () => {
    for (const value of ["__proto__", "toString", "sort_order", {}, null]) expect(projectErrorField(value)).toBeNull();
  });
});
