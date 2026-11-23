import { describe, expect, it } from "vitest";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { jsonLdScript, organizationJsonLd } from "@/lib/seo/organization";

describe("robots", () => {
  it("allows the landing and blocks signed-in areas", () => {
    const { rules, sitemap: map } = robots();
    expect(rules).toMatchObject({ userAgent: "*", allow: "/" });
    const disallow = Array.isArray(rules) ? [] : rules.disallow;
    expect(disallow).toEqual(["/admin", "/oauth", "/profile", "/playground", "/api"]);
    expect(map).toBe("https://dsuc.website/sitemap.xml");
  });
});

describe("sitemap", () => {
  it("lists only public pages", () => {
    expect(sitemap().map((entry) => entry.url)).toEqual(["https://dsuc.website/"]);
  });
});

describe("organization JSON-LD", () => {
  it("names the club and links its channels", () => {
    const data = organizationJsonLd();
    expect(data).toMatchObject({ "@type": "Organization", name: "DUT Superteam University Club", url: "https://dsuc.website" });
    expect(data.sameAs).toContain("https://x.com/dsuc_sol");
    expect(data.sameAs).toContain("https://luma.com/superteamdut");
  });

  it("escapes < so the script tag cannot be closed early", () => {
    expect(jsonLdScript({ a: "</script>" })).toBe('{"a":"\\u003c/script>"}');
  });
});
