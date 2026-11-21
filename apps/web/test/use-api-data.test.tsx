// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiFetch } from "@/lib/api/client";
import { useApiData } from "@/lib/api/use-api-data";

vi.mock("@/lib/api/client", () => ({ apiFetch: vi.fn() }));
type Value = { value: string };
const parse = (raw: unknown) => raw as Value;
function Harness({ refreshKey = 0, enabled = true }: { refreshKey?: string | number; enabled?: boolean }) {
  const { data, error, loading } = useApiData("/courses?limit=3", parse, enabled, refreshKey);
  return <output>{JSON.stringify({ data, error: error?.message ?? null, loading })}</output>;
}
function deferred() {
  let resolve!: (value: Value) => void;
  const promise = new Promise<Value>((done) => { resolve = done; });
  return { promise, resolve };
}
let host: HTMLDivElement, root: Root;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.mocked(apiFetch).mockReset();
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });
async function render(refreshKey?: string | number, enabled = true) {
  await act(async () => root.render(<Harness refreshKey={refreshKey} enabled={enabled} />));
}
const state = () => JSON.parse(host.textContent!);

describe("API data refresh key", () => {
  it("retries the identical contracted URL and hides the old error while loading", async () => {
    vi.mocked(apiFetch).mockRejectedValueOnce(new Error("offline"));
    await render();
    expect(state()).toEqual({ data: null, error: "offline", loading: false });
    const next = deferred(); vi.mocked(apiFetch).mockReturnValue(next.promise);
    await render(1);
    expect(state()).toEqual({ data: null, error: null, loading: true });
    expect(vi.mocked(apiFetch).mock.calls.map(([path]) => path)).toEqual(["/courses?limit=3", "/courses?limit=3"]);
    await act(async () => next.resolve({ value: "current" }));
    expect(state()).toEqual({ data: { value: "current" }, error: null, loading: false });
    await render(1);
    expect(apiFetch).toHaveBeenCalledTimes(2);
  });

  it("ignores an older response after refresh without replacing the newer read", async () => {
    const old = deferred(), current = deferred();
    vi.mocked(apiFetch).mockReturnValueOnce(old.promise).mockReturnValueOnce(current.promise);
    await render(0); await render("manual-refresh");
    await act(async () => old.resolve({ value: "old" }));
    expect(state()).toEqual({ data: null, error: null, loading: true });
    await act(async () => current.resolve({ value: "new" }));
    expect(state().data).toEqual({ value: "new" });
  });

  it("does not fetch or show loading while disabled, even if the key changes", async () => {
    vi.mocked(apiFetch).mockResolvedValue({ value: "enabled" });
    await render(0, false); await render(1, false);
    expect(apiFetch).not.toHaveBeenCalled();
    expect(state()).toEqual({ data: null, error: null, loading: false });
    await render(1, true);
    expect(apiFetch).toHaveBeenCalledTimes(1);
    expect(state().data).toEqual({ value: "enabled" });
  });
});
