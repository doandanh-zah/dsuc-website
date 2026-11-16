import { describe, expect, it } from "vitest";
import type { Me } from "@/lib/api/types";
import { ADMIN_POSITIONS, isAdmin, isMemberOrMentor } from "@/lib/auth/roles";

const who = (role: Me["role"], position: string | null = null) => ({ role, position });

describe("isAdmin", () => {
  it.each(ADMIN_POSITIONS)("member + %s is admin", (position) => {
    expect(isAdmin(who("member", position))).toBe(true);
  });

  it.each([
    ["member without position", who("member")],
    ["member with an empty position", who("member", "")],
    ["member with a non-admin position", who("member", "member")],
    ["member with a lead position", who("member", "lead")],
    ["member with wrong casing", who("member", "President")],
    ["mentor with an admin position", who("mentor", "president")],
    ["community with an admin position", who("community", "corelead")],
    ["community", who("community")],
    ["mentor", who("mentor")],
  ])("%s is not admin", (_, me) => {
    expect(isAdmin(me)).toBe(false);
  });

  it("is false without a user", () => {
    expect(isAdmin(null)).toBe(false);
    expect(isAdmin(undefined)).toBe(false);
  });
});

describe("isMemberOrMentor", () => {
  it("accepts member and mentor only", () => {
    expect(isMemberOrMentor(who("member"))).toBe(true);
    expect(isMemberOrMentor(who("mentor"))).toBe(true);
    expect(isMemberOrMentor(who("community"))).toBe(false);
    expect(isMemberOrMentor(null)).toBe(false);
  });
});
