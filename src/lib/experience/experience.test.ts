import { describe, it, expect } from "vitest";
import { sanitizeInterests, primaryRoleForInterests, INTEREST_KEYS } from "./interests";
import { SERVICES, serviceBySlug } from "./services";
import { readIntent, preselectedInterests, signupHref } from "./returnPath";
import { shouldOnboard, afterSignIn, welcomeHref } from "./onboardingGate";
import { launchSteps, isEstablishedOperator, type OperatorHome } from "./home";

const now = Date.parse("2026-12-26T12:00:00Z");
const recent = "2026-12-25T12:00:00Z";
const old = "2026-01-01T00:00:00Z";

describe("interests", () => {
  it("offers exactly the nine options", () => {
    expect(INTEREST_KEYS).toHaveLength(9);
  });
  it("drops unknown values and duplicates, keeping canonical order", () => {
    expect(sanitizeInterests(["offer_coffee", "admin", "start_business", "offer_coffee"])).toEqual(["start_business", "offer_coffee"]);
    expect(sanitizeInterests("start_business")).toEqual([]);
  });
  it("suggests only self-service account types", () => {
    expect(primaryRoleForInterests(["sell_locations"])).toBe("locator");
    expect(primaryRoleForInterests(["workplace_coffee"])).toBe("location_manager");
    expect(primaryRoleForInterests(["sell_locations", "start_business"])).toBe("operator");
    expect(primaryRoleForInterests(["sell_products"])).toBeNull();
  });
});

describe("service journeys", () => {
  it("each service maps to real interests and a same-site destination", () => {
    expect(SERVICES).toHaveLength(10);
    for (const s of SERVICES) {
      expect(s.interests.length).toBeGreaterThan(0);
      expect(s.next.startsWith("/")).toBe(true);
      expect(serviceBySlug(s.slug)).toBe(s);
    }
  });
  it("gives signed-in customers a button to the service, never to sign up or sign in again", () => {
    for (const s of SERVICES) {
      expect(s.memberCta.trim().length, s.slug).toBeGreaterThan(0);
      expect(s.memberCta, s.slug).not.toMatch(/sign ?(up|in)|create|register|free account/i);
    }
    expect(serviceBySlug("financing")).toMatchObject({ next: "/financing", memberCta: "Start your financing application" });
  });
  it("contains no prices or statistics", () => {
    const copy = JSON.stringify(SERVICES);
    expect(copy).not.toMatch(/\$\d|\d+%|\d{2,}\+/);
  });
});

describe("intent preservation", () => {
  it("keeps a known intent and a safe next path", () => {
    expect(readIntent({ intent: "coffee", next: "/coffee/orders" })).toEqual({ intent: "coffee", next: "/coffee/orders" });
  });
  it("falls back to the service destination", () => {
    expect(readIntent({ intent: "location-marketplace" })).toEqual({ intent: "location-marketplace", next: "/browse-requests" });
  });
  it("rejects off-site and script destinations and unknown intents", () => {
    expect(readIntent({ intent: "nope", next: "https://evil.example/x" })).toEqual({ intent: null, next: null });
    expect(readIntent({ next: "//evil.example" }).next).toBeNull();
    expect(readIntent({ next: "javascript:alert(1)" }).next).toBeNull();
  });
  it("preselects interests from the entry point unless the person already chose", () => {
    expect(preselectedInterests("locators")).toEqual(["sell_locations"]);
    expect(preselectedInterests("locators", ["offer_coffee"])).toEqual(["offer_coffee"]);
    expect(preselectedInterests(null)).toEqual([]);
  });
  it("builds signup links", () => {
    expect(signupHref("coffee")).toBe("/signup?intent=coffee");
    expect(signupHref()).toBe("/signup");
  });
});

describe("onboarding gate", () => {
  const user = (created: string, meta: Record<string, unknown> = {}) => ({ created_at: created, user_metadata: meta });
  it("asks new accounts that have not answered", () => {
    expect(shouldOnboard(user(recent), { role: "operator" }, now)).toBe(true);
  });
  it("never interrupts existing customers, those who answered, storefront customers or staff", () => {
    expect(shouldOnboard(user(old), { role: "operator" }, now)).toBe(false);
    expect(shouldOnboard(user(recent, { onboarding_completed_at: recent }), { role: "operator" }, now)).toBe(false);
    // S4-01C: "Skip for Now" is remembered, so the welcome step is not offered again.
    expect(shouldOnboard(user(recent, { onboarding_skipped_at: recent }), { role: "operator" }, now)).toBe(false);
    expect(shouldOnboard(user(recent), { role: "customer" }, now)).toBe(false);
    expect(shouldOnboard(user(recent), { role: "operator", storefront_tenant_id: "t1" }, now)).toBe(false);
    expect(shouldOnboard(user(recent), { role: "sales" }, now)).toBe(false);
    expect(shouldOnboard(user(recent), { role: "admin" }, now)).toBe(false);
  });
  it("carries the destination through the welcome step", () => {
    expect(welcomeHref("/browse-requests", "location-marketplace")).toBe("/welcome?next=%2Fbrowse-requests&intent=location-marketplace");
    expect(welcomeHref("/dashboard")).toBe("/welcome");
    expect(afterSignIn(user(old), { role: "operator" }, "/coffee")).toBe("/coffee");
    expect(afterSignIn(user(old), { role: "operator" }, "/welcome")).toBe("/welcome");
  });
});

// S4-01C superseded "first-onboarding account type": choosing goals no
// longer changes the account role (brief §5/§6). See
// src/lib/journeys/preferences.test.ts and e2e/specs/11-experience.spec.ts
// ("choosing goals never grants access").

describe("home derivations", () => {
  const op = (o: Partial<OperatorHome> = {}): OperatorHome => ({
    savedLocations: 0, openLocationRequests: 3, listings: 0, equipmentPurchases: 0, placementContracts: 0, activeOrders: [], financing: null, ...o,
  });
  it("launch steps are done only when a real record exists", () => {
    const steps = launchSteps({ onboarded: true, operator: op({ financing: { status: "submitted", date: null } }) });
    expect(steps.map((s) => [s.key, s.done])).toEqual([["goals", true], ["equipment", false], ["financing", true], ["location", false]]);
  });
  it("an operator with any activity is established; open marketplace requests alone are not activity", () => {
    expect(isEstablishedOperator({ operator: op() })).toBe(false);
    expect(isEstablishedOperator({ operator: op({ listings: 1 }) })).toBe(true);
  });
});
