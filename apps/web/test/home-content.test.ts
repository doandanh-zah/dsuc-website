import { describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/errors";
import { loadHomeContent, MAX_STATS, selectPartners, selectStats } from "@/lib/landing/home-content";
import { sectionLinks } from "@/lib/landing/nav";

const stat = (id: string, sort_order: number, visible = true) => ({
  id,
  value: `${id}0`,
  label_vi: `Nhãn ${id}`,
  label_en: `Label ${id}`,
  sort_order,
  visible,
});

const partner = (id: string, sort_order: number, visible = true) => ({
  id,
  name: `Đối tác ${id}`,
  logo_url: `https://cdn.example.com/${id}.svg`,
  url: `https://example.com/${id}`,
  sort_order,
  visible,
});

describe("selectStats", () => {
  it("keeps visible rows only, ordered by sort_order", () => {
    const rows = [stat("c", 3), stat("hidden", 0, false), stat("a", 1), stat("b", 2)];
    expect(selectStats(rows).map((s) => s.id)).toEqual(["a", "b", "c"]);
  });

  it("keeps API order for equal sort_order", () => {
    expect(selectStats([stat("x", 1), stat("y", 1), stat("z", 0)]).map((s) => s.id)).toEqual(["z", "x", "y"]);
  });

  it("drops malformed rows and non-array payloads", () => {
    expect(selectStats([stat("a", 1), null, "x", { id: "b" }, { ...stat("c", 2), value: " " }])).toHaveLength(1);
    expect(selectStats({ data: [stat("a", 1)] })).toEqual([]);
    expect(selectStats(undefined)).toEqual([]);
  });

  it("shows at most six cells", () => {
    const rows = Array.from({ length: 9 }, (_, i) => stat(String(i), i));
    expect(selectStats(rows)).toHaveLength(MAX_STATS);
  });
});

describe("selectPartners", () => {
  it("keeps visible rows only, ordered by sort_order", () => {
    const rows = [partner("b", 2), partner("off", 1, false), partner("a", 1)];
    expect(selectPartners(rows).map((p) => p.id)).toEqual(["a", "b"]);
  });

  it("drops rows whose link or logo is not a usable URL", () => {
    const rows = [
      { ...partner("js", 1), url: "javascript:alert(1)" },
      { ...partner("nologo", 2), logo_url: "" },
      { ...partner("data", 3), logo_url: "data:image/svg+xml,<svg/>" },
      { ...partner("local", 4), logo_url: "/dsuc-mark.png" },
      partner("ok", 5),
    ];
    expect(selectPartners(rows).map((p) => p.id)).toEqual(["local", "ok"]);
  });
});

describe("loadHomeContent", () => {
  it("requests both public endpoints and returns the visible rows", async () => {
    const fetcher = vi.fn(async (path: string) =>
      path === "/public/stats" ? [stat("b", 2), stat("a", 1)] : [partner("p", 1), partner("q", 2, false)],
    );
    const content = await loadHomeContent(fetcher as never);
    expect(fetcher.mock.calls.map(([path]) => path).sort()).toEqual(["/public/partners", "/public/stats"]);
    expect(content.stats.map((s) => s.id)).toEqual(["a", "b"]);
    expect(content.partners.map((p) => p.id)).toEqual(["p"]);
  });

  it("hides a section whose request fails, without affecting the other", async () => {
    const fetcher = vi.fn(async (path: string) => {
      if (path === "/public/stats") throw new ApiError(500, "server_error", "boom");
      return [partner("p", 1)];
    });
    await expect(loadHomeContent(fetcher as never)).resolves.toEqual({ stats: [], partners: [partner("p", 1)] });
  });

  it("returns empty content when everything fails", async () => {
    const fetcher = vi.fn(async () => {
      throw new TypeError("network down");
    });
    await expect(loadHomeContent(fetcher as never)).resolves.toEqual({ stats: [], partners: [] });
  });
});

describe("sectionLinks", () => {
  const labels = (show: { stats: boolean; partners: boolean }) => sectionLinks(show).map((l) => l.label);

  it("leaves out Tác động and Đối tác while their sections are hidden", () => {
    expect(labels({ stats: false, partners: false })).toEqual(["Về DSUC", "Sứ mệnh", "Hoạt động", "Hỏi đáp"]);
  });

  it("adds each link only when its section has data", () => {
    expect(labels({ stats: true, partners: false })).toEqual(["Về DSUC", "Sứ mệnh", "Tác động", "Hoạt động", "Hỏi đáp"]);
    expect(labels({ stats: true, partners: true })).toEqual([
      "Về DSUC",
      "Sứ mệnh",
      "Tác động",
      "Hoạt động",
      "Đối tác",
      "Hỏi đáp",
    ]);
  });
});
