import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { jsonLdScript, organizationJsonLd } from "@/lib/seo/organization";

const WEB_ROOT = process.cwd();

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

describe("favicon and default OG image", () => {
  it("uses app/icon.png and app/apple-icon.png without conflicting legacy favicon or root OG route files", () => {
    expect(existsSync(join(WEB_ROOT, "app", "icon.png"))).toBe(true);
    expect(existsSync(join(WEB_ROOT, "app", "apple-icon.png"))).toBe(true);
    expect(existsSync(join(WEB_ROOT, "app", "favicon.ico"))).toBe(false);
    expect(existsSync(join(WEB_ROOT, "app", "apple-icon.tsx"))).toBe(false);
    expect(existsSync(join(WEB_ROOT, "app", "opengraph-image.tsx"))).toBe(false);
    expect(existsSync(join(WEB_ROOT, "app", "twitter-image.tsx"))).toBe(false);
    expect(existsSync(join(WEB_ROOT, "app", "verify", "[code]", "opengraph-image.tsx"))).toBe(true);
    expect(existsSync(join(WEB_ROOT, "app", "verify", "[code]", "twitter-image.tsx"))).toBe(true);
  });

  it("points root OpenGraph and Twitter metadata to /images/act-08.jpg with accurate dimensions", () => {
    expect(existsSync(join(WEB_ROOT, "public", "images", "act-08.jpg"))).toBe(true);
    const layoutSource = readFileSync(join(WEB_ROOT, "app", "layout.tsx"), "utf8");
    expect(layoutSource).toContain('url: "/images/act-08.jpg"');
    expect(layoutSource).toContain("width: 1500");
    expect(layoutSource).toContain("height: 845");
  });
});
