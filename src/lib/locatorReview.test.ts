import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/supabaseAdmin", () => ({ supabaseAdmin: {} }));
import { MAX_REVIEW_NOTE, isLocatorStatus, locatorDecisionError } from "./locatorReview";

describe("ONB-01 admin locator decisions", () => {
  it("accepts only known statuses", () => {
    for (const s of ["pending_approval", "changes_requested", "approved", "rejected"]) expect(isLocatorStatus(s)).toBe(true);
    for (const s of ["", "Approved", "admin", null, 1]) expect(isLocatorStatus(s)).toBe(false);
    expect(locatorDecisionError("superuser", null)).toMatch(/must be one of/);
  });

  it("requesting changes needs a note of reasonable length", () => {
    expect(locatorDecisionError("changes_requested", "")).toMatch(/what to change/);
    expect(locatorDecisionError("changes_requested", "   ")).toMatch(/what to change/);
    expect(locatorDecisionError("changes_requested", "x".repeat(MAX_REVIEW_NOTE + 1))).toMatch(/limited/);
    expect(locatorDecisionError("changes_requested", "Add your license")).toBeNull();
  });

  it("other decisions need no note", () => {
    expect(locatorDecisionError("approved", undefined)).toBeNull();
    expect(locatorDecisionError("rejected", null)).toBeNull();
  });
});
