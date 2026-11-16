import { afterEach, describe, expect, it, vi } from "vitest";
import { GET as apply } from "@/app/apply/route";
import { GET as events } from "@/app/events/route";
import { GET as hackathon } from "@/app/hackathon/route";
import { DEFAULT_LINKS, safeExternalUrl } from "@/lib/links";

afterEach(() => vi.unstubAllEnvs());

describe("external link redirects", () => {
  it.each([
    ["/apply", apply, "NEXT_PUBLIC_APPLY_FORM_URL", "https://forms.example.test/apply"],
    ["/events", events, "NEXT_PUBLIC_LUMA_URL", "https://luma.example.test/club"],
    ["/hackathon", hackathon, "NEXT_PUBLIC_EARN_URL", "https://earn.example.test/"],
  ] as const)("%s redirects to %s", (_, GET, env, url) => {
    vi.stubEnv(env, url);
    const res = GET();
    expect(res.status).toBe(307);
    expect(res.headers.get("Location")).toBe(url);
  });

  it.each([
    [apply, "NEXT_PUBLIC_APPLY_FORM_URL", DEFAULT_LINKS.apply],
    [events, "NEXT_PUBLIC_LUMA_URL", DEFAULT_LINKS.events],
    [hackathon, "NEXT_PUBLIC_EARN_URL", DEFAULT_LINKS.hackathon],
  ] as const)("falls back to the default when %s is empty", (GET, env, fallback) => {
    vi.stubEnv(env, "");
    expect(new URL(GET().headers.get("Location")!).toString()).toBe(new URL(fallback).toString());
  });
});

describe("safeExternalUrl", () => {
  it("rejects non-http(s) and malformed values", () => {
    expect(safeExternalUrl("javascript:alert(1)", "https://a.test/")).toBe("https://a.test/");
    expect(safeExternalUrl("not a url", "https://a.test/")).toBe("https://a.test/");
    expect(safeExternalUrl("  https://b.test/x  ", "https://a.test/")).toBe("https://b.test/x");
  });
});
