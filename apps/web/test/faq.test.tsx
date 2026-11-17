import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FaqList } from "@/components/landing/faq";
import { FAQ_ITEMS, faqFocusTarget, toggleFaq } from "@/lib/landing/faq";

describe("toggleFaq", () => {
  it("opens a closed item and closes the others", () => {
    expect(toggleFaq(null, "a")).toBe("a");
    expect(toggleFaq("a", "b")).toBe("b");
  });

  it("closes the item that is already open", () => {
    expect(toggleFaq("a", "a")).toBeNull();
  });
});

describe("faqFocusTarget", () => {
  it("moves with the arrow keys and wraps around", () => {
    expect(faqFocusTarget("ArrowDown", 0, 5)).toBe(1);
    expect(faqFocusTarget("ArrowDown", 4, 5)).toBe(0);
    expect(faqFocusTarget("ArrowUp", 0, 5)).toBe(4);
    expect(faqFocusTarget("ArrowUp", 3, 5)).toBe(2);
  });

  it("jumps to the ends with Home and End, ignores other keys", () => {
    expect(faqFocusTarget("Home", 3, 5)).toBe(0);
    expect(faqFocusTarget("End", 1, 5)).toBe(4);
    expect(faqFocusTarget("Enter", 1, 5)).toBeNull();
    expect(faqFocusTarget("ArrowDown", 0, 0)).toBeNull();
  });
});

describe("FaqList", () => {
  const html = renderToStaticMarkup(<FaqList />);

  it("renders every question as a button wired to its answer", () => {
    expect(html.match(/<button/g)).toHaveLength(FAQ_ITEMS.length);
    for (const item of FAQ_ITEMS) {
      expect(html).toContain(`id="faq-q-${item.id}"`);
      expect(html).toContain(`aria-controls="faq-a-${item.id}"`);
      expect(html).toContain(`aria-labelledby="faq-q-${item.id}"`);
    }
  });

  it("opens only the first answer by default", () => {
    expect(html.match(/aria-expanded="true"/g)).toHaveLength(1);
    expect(html.match(/aria-expanded="false"/g)).toHaveLength(FAQ_ITEMS.length - 1);
    expect(html.indexOf('aria-expanded="true"')).toBeLessThan(html.indexOf('aria-expanded="false"'));
    // Closed answers are inert: out of the tab order and hidden from assistive tech.
    expect(html.match(/ inert=""/g)).toHaveLength(FAQ_ITEMS.length - 1);
  });

  it("can start fully closed", () => {
    const closed = renderToStaticMarkup(<FaqList defaultOpenId={null} />);
    expect(closed).not.toContain('aria-expanded="true"');
  });
});
