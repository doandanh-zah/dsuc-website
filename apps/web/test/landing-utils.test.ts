import { describe, expect, it } from "vitest";
import { daNangTime, msToNextMinute } from "@/lib/landing/clock";
import { litWords, revealProgress } from "@/lib/landing/reveal";

describe("daNangTime", () => {
  it("formats GMT+7 as 24h HH:mm, whatever the local zone", () => {
    expect(daNangTime(new Date("2026-11-16T02:41:00Z"))).toBe("09:41");
    expect(daNangTime(new Date("2026-11-16T17:05:00Z"))).toBe("00:05");
    expect(daNangTime(new Date("2026-11-16T16:59:59Z"))).toBe("23:59");
  });
});

describe("msToNextMinute", () => {
  it("counts down to the start of the next minute", () => {
    expect(msToNextMinute(new Date("2026-11-16T02:41:00.000Z"))).toBe(60_000);
    expect(msToNextMinute(new Date("2026-11-16T02:41:59.500Z"))).toBe(500);
  });
});

describe("revealProgress", () => {
  const vh = 1000;

  it("is 0 before the block enters and 1 after it has passed", () => {
    expect(revealProgress({ top: 900, height: 300 }, vh)).toBe(0);
    expect(revealProgress({ top: 850, height: 300 }, vh)).toBe(0);
    expect(revealProgress({ top: 150, height: 300 }, vh)).toBe(1);
    expect(revealProgress({ top: -500, height: 300 }, vh)).toBe(1);
  });

  it("grows linearly in between", () => {
    // from = 850, to = 450 - 300 = 150; halfway is top = 500.
    expect(revealProgress({ top: 500, height: 300 }, vh)).toBeCloseTo(0.5);
  });
});

describe("litWords", () => {
  it("maps progress to a whole number of words", () => {
    expect(litWords(0, 26)).toBe(0);
    expect(litWords(0.5, 26)).toBe(13);
    expect(litWords(1, 26)).toBe(26);
    expect(litWords(2, 26)).toBe(26);
    expect(litWords(-1, 26)).toBe(0);
  });
});
