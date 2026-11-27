import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CourseCard, courseStatus } from "@/components/academy/course-card";
import { MemberCard, type MemberCardData } from "@/components/members/member-card";
import { ProgressBar } from "@/components/ui/progress-bar";
import type { Course } from "@/lib/api/home";
import { departmentLabel, displayName, initials, memberKind, shortGreetingName } from "@/lib/members/labels";

const base: MemberCardData = {
  handle: "minhkhoa",
  display_name: "Trần Minh Khoa",
  avatar_url: null,
  role: "member",
  position: "corelead",
  department: "Technical",
  member_number: 2,
  socials: { x: "https://x.com/k", github: "javascript:alert(1)", telegram: null, website: null },
};

describe("member labels", () => {
  it("builds plain initials from the last two words", () => {
    expect(initials("Nguyễn Ánh Dương")).toBe("AD");
    expect(initials("Đức")).toBe("DU");
    expect(initials("  ")).toBe("?");
  });

  it("falls back from display name to handle to the given text", () => {
    expect(displayName({ display_name: " ", handle: "khoa" }, "bạn")).toBe("khoa");
    expect(displayName(null, "bạn")).toBe("bạn");
  });

  it("extracts the short given name for the home hero greeting", () => {
    expect(shortGreetingName({ display_name: "Đoàn Đỗ Thành Danh", handle: "danh" }, "bạn")).toBe("Danh");
    expect(shortGreetingName({ display_name: "Nguyễn Minh Anh", handle: "anh" }, "bạn")).toBe("Anh");
    expect(shortGreetingName({ display_name: "Zah", handle: "zah" }, "bạn")).toBe("Zah");
    expect(shortGreetingName({ display_name: "  Đoàn   Đỗ   Thành   Danh  ", handle: "danh" }, "bạn")).toBe("Danh");
    expect(shortGreetingName({ display_name: "   ", handle: "khoa" }, "bạn")).toBe("khoa");
    expect(shortGreetingName({ display_name: null, handle: "  khoa  " }, "bạn")).toBe("khoa");
    expect(shortGreetingName({ display_name: "", handle: "  " }, "bạn")).toBe("bạn");
    expect(shortGreetingName(null, "builder")).toBe("builder");
  });

  it("picks the card colour kind", () => {
    expect(memberKind({ role: "member", position: "corelead" })).toBe("lead");
    expect(memberKind({ role: "member", position: "media" })).toBe("member");
    expect(memberKind({ role: "mentor", position: "president" })).toBe("mentor");
    expect(departmentLabel("Ban Media")).toBe("Ban Media");
  });

  it("resolves custom department UUID keys via departmentNames and hides unresolved UUIDs", () => {
    const uuid = "df498da5-0e49-48de-b633-e3fa1ae6c94a";
    expect(departmentLabel(uuid, "vi", { [uuid]: "Technical" })).toBe("Ban Technical");
    expect(departmentLabel(uuid, "en", { [uuid]: "Technical" })).toBe("Technical Team");
    expect(departmentLabel(uuid, "vi")).toBeNull();
    expect(departmentLabel(uuid, "en", {})).toBeNull();
  });
});

describe("MemberCard", () => {
  it("shows number, badges, title and only safe social links", () => {
    const html = renderToStaticMarkup(<MemberCard member={base} />);
    expect(html).toContain("#002");
    expect(html).toContain("Core lead");
    expect(html).toContain('href="/members/minhkhoa"');
    expect(html).toContain("https://x.com/k");
    expect(html).not.toContain("javascript:");
    expect(html).not.toMatch(/K2\d/);
  });

  it("shows the department for a plain member and no position badge for mentors", () => {
    const html = renderToStaticMarkup(<MemberCard member={{ ...base, role: "mentor", position: null }} />);
    expect(html).toContain("Ban Technical");
    expect(html).not.toContain("Core lead");
  });

  it("resolves custom department UUIDs via departmentNames and avoids showing raw UUIDs", () => {
    const uuid = "df498da5-0e49-48de-b633-e3fa1ae6c94a";
    const resolved = renderToStaticMarkup(
      <MemberCard member={{ ...base, position: null, department: uuid }} departmentNames={{ [uuid]: "Technical" }} />,
    );
    expect(resolved).toContain("Ban Technical");
    expect(resolved).not.toContain(uuid);

    const unresolved = renderToStaticMarkup(<MemberCard member={{ ...base, position: null, department: uuid }} />);
    expect(unresolved).not.toContain(uuid);
    expect(unresolved).toContain(">Member<");
  });

  it("removes decorative copies from the tab order", () => {
    const html = renderToStaticMarkup(<MemberCard member={base} tabbable={false} />);
    expect(html.match(/tabindex="-1"/g)?.length).toBe(2);
  });

  it("renders a full-bleed square avatar when avatar_url is set and initials fallback otherwise", () => {
    const withAvatar = renderToStaticMarkup(
      <MemberCard member={{ ...base, avatar_url: "https://cdn.dsuc.website/khoa.jpg" }} />,
    );
    expect(withAvatar).toContain('src="https://cdn.dsuc.website/khoa.jpg"');
    expect(withAvatar).toContain("h-full w-full object-cover");
    expect(withAvatar).toContain("overflow-hidden rounded-lg");
    expect(withAvatar).not.toContain("width:96px");
    expect(withAvatar).not.toContain(">MK<");

    const withoutAvatar = renderToStaticMarkup(<MemberCard member={{ ...base, avatar_url: null }} />);
    expect(withoutAvatar).toContain(">MK<");
    expect(withoutAvatar).toContain("width:96px");
  });
});

const course: Course = {
  id: "c1",
  slug: "rust",
  title: "Rust & Anchor",
  track: "Solana Developer",
  cover_url: null,
  lesson_count: 12,
  duration_minutes: 480,
  level: "beginner",
};

describe("CourseCard", () => {
  it("derives the status from progress", () => {
    expect([courseStatus(undefined), courseStatus(0), courseStatus(60), courseStatus(100)]).toEqual([
      "not_started",
      "not_started",
      "in_progress",
      "completed",
    ]);
  });

  it("renders each status", () => {
    expect(renderToStaticMarkup(<CourseCard course={course} />)).toContain("Bắt đầu học");
    const progress = renderToStaticMarkup(<CourseCard course={course} progress={60} />);
    expect(progress).toContain("Học tiếp");
    expect(progress).toContain('aria-valuenow="60"');
    const done = renderToStaticMarkup(<CourseCard course={course} progress={100} />);
    expect(done).toContain("Xem chứng chỉ");
    expect(done).toContain("Lộ trình Solana Developer");
    expect(done).toContain("8 giờ");
  });
});

describe("ProgressBar", () => {
  it("clamps and turns complete at 100", () => {
    expect(renderToStaticMarkup(<ProgressBar value={140} />)).toContain("Hoàn thành");
    expect(renderToStaticMarkup(<ProgressBar value={-3} />)).toContain('aria-valuenow="0"');
  });
});
