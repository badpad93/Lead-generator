import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase", () => ({ createBrowserClient: () => ({}) }));
vi.mock("@/lib/auth", () => ({ consumeInviteToken: () => null }));

import { authErrorFrom, isRegistrationRequired, registrationRequiredHref } from "./callbackSteps";

describe("first-time social sign-in refused by the account creation hook", () => {
  const HOOK = "Registration required: please create your Vending Connector account from the sign-up page.";

  it("reads the error from the query (PKCE) or the fragment (implicit)", () => {
    expect(authErrorFrom(new URLSearchParams({ error: "access_denied", error_description: HOOK }), "")).toBe(HOOK);
    expect(authErrorFrom(new URLSearchParams(), `#error=access_denied&error_description=${encodeURIComponent(HOOK)}`)).toBe(HOOK);
    expect(authErrorFrom(new URLSearchParams("flow=login"), "#access_token=a&refresh_token=b")).toBeNull();
  });

  it("recognizes the hook's refusal only", () => {
    expect(isRegistrationRequired(HOOK)).toBe(true);
    expect(isRegistrationRequired("Signups not allowed for this instance")).toBe(true);
    expect(isRegistrationRequired("Email link is invalid or has expired")).toBe(false);
  });

  it("goes to registration Step 1 keeping a safe destination, never an external one", () => {
    expect(registrationRequiredHref("/financing?machine=m1", null)).toBe("/signup?notice=no-account&next=%2Ffinancing%3Fmachine%3Dm1");
    expect(registrationRequiredHref("https://evil.example", null)).toBe("/signup?notice=no-account");
    expect(registrationRequiredHref(null, null)).toBe("/signup?notice=no-account");
  });

  it("tells a storefront visitor to ask their operator (enrollment is invitation-only)", () => {
    expect(registrationRequiredHref("/coffee", "twelve28")).toMatch(/^\/login\?storefront=twelve28&error=/);
  });
});
