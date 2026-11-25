import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { proxy } from "@/proxy";
import { ADMIN_ORIGIN, adminInternalPath, adminPath, adminUiHref, canonicalAdminUrl, isAdminHost, publicSiteHref, adminEntryHref } from "@/lib/admin-url";
import { currentAdminItem } from "@/lib/admin-nav";

const response = (url: string, headers?: HeadersInit) => proxy(new NextRequest(url, { headers }));
describe("canonical Admin host routing", () => {
  it.each([
    ["/admin", "/"], ["/admin/", "/"], ["/admin/users", "/users"], ["/%61dmin/users", "/users"],
    ["/admin/courses/c1?tab=settings&filter=all", "/courses/c1?tab=settings&filter=all"],
    ["/admin/badges/edit?id=b1", "/badges/edit?id=b1"],
  ])("redirects public %s to the fixed admin origin", (path, expected) => {
    const r = response(`https://dsuc.website${path}`);
    expect(r.status).toBe(308);
    expect(r.headers.get("location")).toBe(`${ADMIN_ORIGIN}${expected}`);
  });
  it.each([
    ["/", "/admin/content"], ["/users", "/admin/users"], ["/courses", "/admin/courses"],
    ["/courses/c1", "/admin/course-edit"], ["/courses/c1/lessons/l1", "/admin/lesson-edit"], ["/courses/c1/lessons/l1/exercises/e1", "/admin/exercise-edit"],
    ["/videos", "/admin/videos"], ["/videos/v1", "/admin/video-edit"],
    ["/badges/new", "/admin/badges/new"],
    ["/badges/edit?id=b1", "/admin/badges/edit?id=b1"], ["/missing", "/admin/missing"],
  ])("rewrites admin %s to the protected internal route", (path, expected) => {
    const r = response(`https://admin.dsuc.website${path}`);
    expect(r.headers.get("x-middleware-rewrite")).toBe(`https://admin.dsuc.website${expected}`);
    expect(r.headers.get("location")).toBeNull();
    expect(r.headers.get("set-cookie")).toBeNull();
  });
  it("canonicalizes an old internal prefix on the admin host in one redirect", () => {
    const r = response("https://admin.dsuc.website/admin/users?page=2");
    expect(r.headers.get("location")).toBe("https://admin.dsuc.website/users?page=2");
    expect(response(r.headers.get("location")!).headers.get("location")).toBeNull();
  });
  it.each(["/api/health", "/_next/static/chunk.js", "/dsuc-mark.png", "/system/sea-mobile.jpg", "/robots.txt"])("leaves asset/API request %s alone", (path) => {
    const r = response(`https://admin.dsuc.website${path}`);
    expect(r.headers.get("x-middleware-next")).toBe("1");
  });
  it.each(["https://preview.vercel.app/admin/users", "http://localhost:3000/admin/users", "https://dsuc.website/administer", "https://admin.dsuc.website.evil.test/users"])("does not infer a canonical admin host from %s", (url) => {
    expect(response(url).headers.get("x-middleware-next")).toBe("1");
  });
  it("ignores forwarded hosts, return-to values, and encoded slashes when choosing the destination origin", () => {
    const r = response("https://dsuc.website/admin/%2F%2Fevil.test?next=https://evil.test", { "x-forwarded-host": "evil.test" });
    expect(new URL(r.headers.get("location")!).origin).toBe(ADMIN_ORIGIN);
    expect(canonicalAdminUrl("/admin//evil.test").origin).toBe(ADMIN_ORIGIN);
    for (const host of ["evil.test", "admin.dsuc.website.evil.test", "admin.dsuc.website@evil.test", "admin.dsuc.website/evil"]) {
      expect(response("https://dsuc.website/admin/users", { host }).headers.get("location")).toBeNull();
    }
    expect(response("https://dsuc.website/users", { "x-forwarded-host": "admin.dsuc.website" }).headers.get("x-middleware-next")).toBe("1");
  });
  it("does not expose the editor placeholder as a clean route", () => {
    expect(response("https://admin.dsuc.website/course-edit").headers.get("x-middleware-rewrite")).toBe("https://admin.dsuc.website/admin/__missing-route");
    expect(response("https://admin.dsuc.website/lesson-edit").headers.get("x-middleware-rewrite")).toBe("https://admin.dsuc.website/admin/__missing-route");
    expect(response("https://admin.dsuc.website/exercise-edit").headers.get("x-middleware-rewrite")).toBe("https://admin.dsuc.website/admin/__missing-route");
    expect(response("https://admin.dsuc.website/video-edit").headers.get("x-middleware-rewrite")).toBe("https://admin.dsuc.website/admin/__missing-route");
  });
  it("uses only exact Host values when the framework URL contains its bind host", () => {
    expect(response("http://localhost:3451/admin/users", { host: "dsuc.website" }).headers.get("location")).toBe("https://admin.dsuc.website/users");
    expect(response("http://localhost:3451/users", { host: "admin.localhost:3451" }).headers.get("x-middleware-rewrite")).toBe("http://localhost:3451/admin/users");
  });
  it("supports an isolated local admin host without moving it to production", () => {
    expect(response("http://admin.localhost:3451/users").headers.get("x-middleware-rewrite")).toBe("http://admin.localhost:3451/admin/users");
    expect(response("http://admin.localhost:3451/admin/users").headers.get("location")).toBe("http://admin.localhost:3451/users");
  });
});

describe("browser admin paths and navigation", () => {
  it("keeps search/hash and maps only the exact internal prefix", () => {
    expect(adminPath("/admin/badges/edit?id=b1#icon")).toBe("/badges/edit?id=b1#icon");
    expect(adminPath("/admin?x=1")).toBe("/?x=1");
    expect(adminPath("/administer")).toBe("/administer");
    expect(adminUiHref("/admin/courses", "/users")).toBe("/courses");
    expect(adminUiHref("/admin/courses", "/admin/users")).toBe("/admin/courses");
    expect(adminInternalPath("/")).toBe("/admin/content");
    expect(currentAdminItem("/courses/c1")?.href).toBe("/admin/courses");
    expect(currentAdminItem("/admin/courses/c1")?.href).toBe("/admin/courses");
    expect(currentAdminItem("/")?.href).toBe("/admin/content");
  });
  it.each(["admin.dsuc.website.evil.test", "eviladmin.dsuc.website", "localhost", "admin.dsuc.website:443"])("requires an exact hostname (%s)", (hostname) => {
    expect(isAdminHost(hostname)).toBe(false);
  });
});


describe("environment-preserving cross-domain entry and recovery links", () => {
  it.each(["", "localhost", "127.0.0.1", "preview.vercel.app", "admin.dsuc.website.evil.test", "dsuc.website.evil.test"])("keeps %s navigation within its environment", (host) => {
    expect(publicSiteHref("/profile", host)).toBe("/profile");
    expect(publicSiteHref("/", host)).toBe("/");
    expect(publicSiteHref("/academy", host)).toBe("/academy");
    expect(adminEntryHref(host)).toBe("/admin");
  });
  it("uses fixed origins only when crossing an identified production boundary", () => {
    expect(adminEntryHref("dsuc.website")).toBe(ADMIN_ORIGIN);
    expect(adminEntryHref("www.dsuc.website")).toBe(ADMIN_ORIGIN);
    expect(adminEntryHref("admin.dsuc.website")).toBe("/");
    expect(publicSiteHref("/profile", "dsuc.website")).toBe("/profile");
    expect(publicSiteHref("/profile", "admin.dsuc.website")).toBe("https://dsuc.website/profile");
    expect(publicSiteHref("/profile", "admin.localhost", "3451")).toBe("http://localhost:3451/profile");
    expect(publicSiteHref("/", "admin.localhost", "evil.test")).toBe("http://localhost/");
  });
});
