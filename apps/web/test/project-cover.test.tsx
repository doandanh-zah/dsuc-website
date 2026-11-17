import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ProjectCover } from "@/components/members/project-cover";
import { MemberCard } from "@/components/members/member-card";

describe("ProjectCover", () => {
  it("shows the image when there is one", () => {
    const html = renderToStaticMarkup(<ProjectCover src="https://i.ibb.co/x.png" title="Ví nhóm" />);
    expect(html).toContain('src="https://i.ibb.co/x.png"');
    expect(html).not.toContain("--gradient-project-cover");
  });

  it("falls back to the DSUC gradient with initials, or an icon without a title", () => {
    const html = renderToStaticMarkup(<ProjectCover src={null} title="Ví nhóm CLB" />);
    expect(html).toContain("var(--gradient-project-cover)");
    expect(html).toContain(">NC<");
    expect(renderToStaticMarkup(<ProjectCover src={null} title="  " size="thumb" />)).toContain("<svg");
  });
});

describe("MemberCard colours", () => {
  const base = { handle: "a", display_name: "A", avatar_url: null, department: null, member_number: 1, socials: null };
  it("uses the per-kind gradient tokens", () => {
    expect(renderToStaticMarkup(<MemberCard member={{ ...base, role: "mentor", position: null }} />)).toContain("var(--card-mentor-end)");
    expect(renderToStaticMarkup(<MemberCard member={{ ...base, role: "member", position: "president" }} />)).toContain("var(--card-lead)");
    expect(renderToStaticMarkup(<MemberCard member={{ ...base, role: "member", position: null }} />)).toContain("var(--card-member)");
  });
});
