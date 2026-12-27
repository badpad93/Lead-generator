import { describe, expect, it } from "vitest";
import { ACCESS_LEVELS, MARKETPLACE_CATEGORIES, categoryById } from "./categories";

describe("marketplace categories", () => {
  it("each links to an existing page with a clear call to action", () => {
    const ids = MARKETPLACE_CATEGORIES.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const c of MARKETPLACE_CATEGORIES) {
      expect(c.href).toMatch(/^\/[a-z-]+(\/[a-z-]+)?$/);
      expect(c.cta.length).toBeGreaterThan(3);
      expect(categoryById(c.id)).toBe(c);
    }
  });

  it("counts read naturally", () => {
    expect(categoryById("locations").countLabel!(1)).toBe("1 open request");
    expect(categoryById("locations").countLabel!(1200)).toBe("1,200 open requests");
  });

  it("makes no pricing, statistics or unsupported promises", () => {
    const copy = JSON.stringify([MARKETPLACE_CATEGORIES.map((c) => [c.title, c.blurb, c.cta]), ACCESS_LEVELS]);
    expect(copy).not.toMatch(/\$|%|guarantee|best|#1|thousands|hundreds/i);
  });
});
