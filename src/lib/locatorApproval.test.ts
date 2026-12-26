import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { LOCATOR_STATE_LABELS, leadGeneratorLockedText, locatorApprovalNotice, locatorState, locatorStatusNotice } from "./locatorApproval";

/* Phase 0B — B4: pending and refused locators get clear guidance, never a payment prompt. */

describe("locatorApprovalNotice", () => {
  it("no notice for approved locators or other roles", () => {
    expect(locatorApprovalNotice("locator", "approved")).toBeNull();
    for (const r of ["operator", "admin", "sales", "placement_partner", "", null]) {
      expect(locatorApprovalNotice(r, "pending_approval")).toBeNull();
    }
  });

  it.each(["pending_approval", null, undefined, "something_else"])("pending guidance for status %s", (status) => {
    const n = locatorApprovalNotice("locator", status);
    expect(n?.kind).toBe("pending");
    expect(n?.body).toMatch(/pending approval/i);
    expect(n?.body).toMatch(/nothing to pay/i);
    expect(leadGeneratorLockedText(n!)).toMatch(/free once your locator account is approved/i);
  });

  it("refused locators are told plainly, not that they are under review", () => {
    const n = locatorApprovalNotice("locator", "rejected");
    expect(n?.kind).toBe("rejected");
    expect(n?.title).not.toMatch(/review/i);
    expect(n?.body).not.toMatch(/pending/i);
    expect(leadGeneratorLockedText(n!)).toBe("Not available on this account");
  });

  it("guidance never mentions a price", () => {
    for (const s of ["pending_approval", "rejected"]) {
      const n = locatorApprovalNotice("locator", s)!;
      expect(`${n.title} ${n.body} ${leadGeneratorLockedText(n)}`).not.toMatch(/\$|per month|\/mo|subscribe/i);
    }
  });
});

describe("B4 screens", () => {
  const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

  it("the new home shows the shared locator guidance", () => {
    expect(read("src/lib/experience/homeData.ts")).toContain("locatorStatusNotice(");
    expect(read("src/app/dashboard/home/LocatorHome.tsx")).toContain('data-testid="locator-status" data-state={notice.kind}');
  });

  it("the legacy dashboard banner and Lead Generator card use the shared guidance", () => {
    const d = read("src/app/dashboard/LegacyDashboard.tsx");
    expect(d).toContain("<LocatorApprovalBanner notice={locatorStatusNotice(profile.role, profile.locator_status, profile, profile.locator_review_note)} />");
    expect(d).toContain("<LeadGeneratorCard role={profile.role} locatorStatus={profile.locator_status} />");
    expect(d).not.toContain('profile.role === "locator" && profile.locator_status !== "approved" && (');
  });

  it("the subscribe page shows guidance instead of a price to unapproved locators", () => {
    const s = read("src/app/tools/lead-generator/subscribe/page.tsx");
    const gate = s.indexOf('access?.reason === "locator_not_approved"');
    expect(gate).toBeGreaterThan(-1);
    expect(gate).toBeLessThan(s.indexOf("$9.99"));
  });

  it("the tool page sends unapproved locators to their dashboard", () => {
    expect(read("src/app/tools/lead-generator/page.tsx")).toContain('body.reason === "locator_not_approved" ? "/dashboard" : "/"');
  });

  it("the locator guidance module is client-safe (no imports)", () => {
    expect(read("src/lib/locatorApproval.ts")).not.toMatch(/^import /m);
  });
});

/* Phase 1 ONB-01: exactly one of five states, each with a plain next step. */
const COMPLETE = { phone: "512-555-0100", address: "1 Test Way", city: "Austin", state: "TX", zip: "78701" };

describe("ONB-01 locator states", () => {
  it.each([
    ["pending_approval", { ...COMPLETE, phone: null }, "incomplete"],
    ["pending_approval", COMPLETE, "pending"],
    [null, COMPLETE, "pending"],
    ["changes_requested", { ...COMPLETE, phone: null }, "changes_requested"],
    ["approved", { ...COMPLETE, zip: null }, "approved"],
    ["rejected", COMPLETE, "rejected"],
  ] as const)("status %s with that profile is %s", (status, profile, state) => {
    expect(locatorState("locator", status, profile)).toBe(state);
  });

  it("without profile details a submitted application reads as pending, not incomplete", () => {
    expect(locatorState("locator", "pending_approval")).toBe("pending");
  });

  it("uses the five customer-facing labels", () => {
    expect(Object.values(LOCATOR_STATE_LABELS)).toEqual(["Application incomplete", "Pending review", "Changes requested", "Approved", "Rejected"]);
  });

  it("approved locators get a path to operator requests and location work", () => {
    const n = locatorStatusNotice("locator", "approved", COMPLETE)!;
    expect(n.actions.map((a) => a.href)).toEqual(["/browse-requests", "/my-listings", "/tools/lead-generator"]);
    expect(locatorApprovalNotice("locator", "approved", COMPLETE)).toBeNull();
  });

  it("changes requested shows the reviewer note and a way to fix it", () => {
    const n = locatorStatusNotice("locator", "changes_requested", COMPLETE, "Add your business license")!;
    expect(n.body).toContain("Add your business license");
    expect(n.actions[0].href).toBe("/complete-profile");
    expect(locatorStatusNotice("locator", "changes_requested", COMPLETE)!.body).toMatch(/email/);
  });

  it("incomplete applications point to the profile, and never to a payment", () => {
    const n = locatorStatusNotice("locator", "pending_approval", {})!;
    expect(n.actions[0].href).toBe("/complete-profile");
    for (const k of ["incomplete", "changes_requested", "approved"] as const) {
      const m = locatorStatusNotice("locator", k === "incomplete" ? "pending_approval" : k, k === "incomplete" ? {} : COMPLETE)!;
      expect(`${m.title} ${m.body}`).not.toMatch(/\$|per month|\/mo|subscribe/i);
    }
  });
});
