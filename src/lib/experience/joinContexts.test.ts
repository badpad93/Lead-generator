import { describe, expect, it } from "vitest";
import { GENERIC_JOIN_CONTEXT, joinContextFor, joinLoginHref, joinNext, joinSignupHref, usesJoinPage } from "./joinContexts";
import { USE_CASES } from "./useCases";
import { serviceBySlug } from "./services";

describe("contextual registration", () => {
  it("adapts the message to what the visitor was trying to open", () => {
    expect(joinContextFor("/browse-requests?state=TX")).toMatchObject({
      headline: "Find Your Next Vending Location",
      benefits: ["Explore available opportunities", "Save locations", "Request location assistance", "Manage your expansion"],
      intent: "location-marketplace",
    });
    expect(joinContextFor("/machines-for-sale/abc")).toMatchObject({
      headline: "Explore Equipment for Your Business",
      benefits: ["Compare equipment", "Access available purchasing information", "Explore financing", "Manage your orders"],
    });
    expect(joinContextFor("/requests/abc").id).toBe("locations");
    expect(joinContextFor("/routes-for-sale").id).toBe("routes");
    expect(joinContextFor("/coffee/apply").id).toBe("coffee");
    expect(joinContextFor("/placement/earnings").id).toBe("locator");
  });

  it("only marketplace pages get the contextual page; member areas keep the login", () => {
    for (const p of ["/browse-requests", "/requests/1", "/machines-for-sale", "/routes-for-sale/1", "/browse-operators", "/post-request", "/coffee", "/website-services"]) {
      expect(usesJoinPage(p), p).toBe(true);
    }
    for (const p of ["/dashboard", "/admin", "/sales", "/profile", "/operator/contracts", "/requestsX", "/coffeehouse", "/tools/lead-generator"]) {
      expect(usesJoinPage(p), p).toBe(false);
    }
    expect(joinContextFor("/dashboard")).toBe(GENERIC_JOIN_CONTEXT);
  });

  it("every context has a real signup intent and How It Works anchor", () => {
    const anchors = new Set(USE_CASES.map((u) => u.id));
    for (const p of ["/browse-requests", "/machines-for-sale", "/routes-for-sale", "/browse-operators", "/post-request", "/coffee", "/placement", "/website-services"]) {
      const c = joinContextFor(p);
      if (c.intent) expect(serviceBySlug(c.intent), p).toBeTruthy();
      expect(anchors.has(c.useCase), `${p} → #${c.useCase}`).toBe(true);
      expect(c.benefits.length).toBeGreaterThanOrEqual(2);
    }
  });

  it("keeps the destination (with filters), the intent and rep credit; drops unsafe destinations", () => {
    const next = joinNext("/browse-requests?state=TX&urgency=asap");
    expect(next).toBe("/browse-requests?state=TX&urgency=asap");
    const ctx = joinContextFor(next);
    expect(joinSignupHref(ctx, next, "Jane Rep")).toBe(
      "/signup?intent=location-marketplace&next=%2Fbrowse-requests%3Fstate%3DTX%26urgency%3Dasap&rep=Jane%20Rep",
    );
    expect(joinSignupHref(ctx, next, "  ")).not.toContain("rep=");
    expect(joinLoginHref(next)).toBe("/login?redirect=%2Fbrowse-requests%3Fstate%3DTX%26urgency%3Dasap");
    for (const bad of ["https://evil.test", "//evil.test", "/\\evil.test", "javascript:alert(1)"]) expect(joinNext(bad), bad).toBeNull();
  });

  it("makes no pricing or unsupported promises", () => {
    const copy = JSON.stringify(["/browse-requests", "/machines-for-sale", "/routes-for-sale", "/browse-operators", "/post-request", "/coffee", "/placement", "/website-services"].map(joinContextFor));
    expect(copy).not.toMatch(/\$|%|guarantee|free leads|reviewed by our team/i);
  });
});
