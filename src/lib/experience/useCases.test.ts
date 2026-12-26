import { describe, expect, it } from "vitest";
import { AUDIENCES, HOW_IT_WORKS_FAQ, USE_CASES, casesForAudience } from "./useCases";
import { SERVICES, serviceBySlug } from "./services";
import { INTEREST_KEYS } from "./interests";
import { readIntent, signupHref } from "./returnPath";

describe("How It Works use cases", () => {
  it("cover every public service journey and every signup interest", () => {
    const linked = new Set(USE_CASES.map((u) => u.service).filter(Boolean));
    for (const s of SERVICES) expect(linked, s.slug).toContain(s.slug);
    const interests = new Set(USE_CASES.flatMap((u) => serviceBySlug(u.service)?.interests ?? []));
    for (const k of INTEREST_KEYS) expect(interests, k).toContain(k);
  });

  it("each has a unique anchor, an audience section, real steps and a start link", () => {
    expect(new Set(USE_CASES.map((u) => u.id)).size).toBe(USE_CASES.length);
    for (const u of USE_CASES) {
      expect(AUDIENCES.map((a) => a.id), u.id).toContain(u.audience);
      expect(u.steps.length, u.id).toBeGreaterThanOrEqual(3);
      expect(u.start.href, u.id).toMatch(/^\/[a-z]/);
      if (u.service) expect(serviceBySlug(u.service), u.id).toBeDefined();
    }
    expect(AUDIENCES.reduce((n, a) => n + casesForAudience(a.id).length, 0)).toBe(USE_CASES.length);
  });

  it("leads with the 10/10/10 program", () => {
    expect(USE_CASES[0]).toMatchObject({ id: "ten-ten-ten", featured: true, start: { href: "/financing", public: true } });
    expect(USE_CASES.filter((u) => u.featured)).toHaveLength(1);
  });

  it("states no prices, quotas or statistics (only the owner-stated $0 down)", () => {
    const text = JSON.stringify({ USE_CASES, HOW_IT_WORKS_FAQ });
    for (const m of text.match(/\$\d[\d,.]*/g) ?? []) expect(m).toBe("$0");
    expect(text).not.toMatch(/\d+%|\bhundreds\b|\bthousands\b/i);
  });

  it("signed-out start links come back to the destination after signup", () => {
    for (const u of USE_CASES.filter((c) => !c.start.public)) {
      const params = new URL(signupHref(u.service ?? null, u.start.href), "https://x.test").searchParams;
      expect(readIntent({ intent: params.get("intent"), next: params.get("next") }).next, u.id).toBe(u.start.href);
    }
  });
});
