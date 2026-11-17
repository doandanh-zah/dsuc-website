import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PartnersSection } from "@/components/landing/partners-section";
import { StatsSection } from "@/components/landing/stats-section";
import type { Partner, SiteStat } from "@/lib/api/types";

const stats: SiteStat[] = [
  { id: "1", value: "120+", label_vi: "Thành viên", label_en: "Members", sort_order: 1, visible: true },
  { id: "2", value: "34", label_vi: "Sự kiện đã tổ chức", label_en: "Events", sort_order: 2, visible: true },
];

const partners: Partner[] = [
  { id: "a", name: "Superteam Vietnam", logo_url: "https://cdn.example.com/st.svg", url: "https://superteam.fun", sort_order: 1, visible: true },
];

describe("StatsSection", () => {
  it("renders nothing without rows", () => {
    expect(renderToStaticMarkup(<StatsSection id="tac-dong" stats={[]} />)).toBe("");
  });

  it("renders one cell per row, in the given order", () => {
    const html = renderToStaticMarkup(<StatsSection id="tac-dong" stats={stats} />);
    expect(html).toContain('id="tac-dong"');
    expect(html).toContain("Dựng bởi builder");
    expect(html.indexOf("120+")).toBeGreaterThan(-1);
    expect(html.indexOf("120+")).toBeLessThan(html.indexOf("34"));
    expect(html).toContain("Sự kiện đã tổ chức");
    expect(html.match(/<dd/g)).toHaveLength(2);
  });
});

describe("PartnersSection", () => {
  it("renders nothing without rows", () => {
    expect(renderToStaticMarkup(<PartnersSection id="doi-tac" partners={[]} />)).toBe("");
  });

  it("renders each logo inside a link that opens a new tab safely", () => {
    const html = renderToStaticMarkup(<PartnersSection id="doi-tac" partners={partners} />);
    expect(html).toContain('id="doi-tac"');
    expect(html).toContain('href="https://superteam.fun"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain('alt="Superteam Vietnam"');
    expect(html).toContain('src="https://cdn.example.com/st.svg"');
  });
});
