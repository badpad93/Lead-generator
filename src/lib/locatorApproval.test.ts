import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { leadGeneratorLockedText, locatorApprovalNotice } from "./locatorApproval";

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

  it("the dashboard banner and Lead Generator card use the shared guidance", () => {
    const d = read("src/app/dashboard/page.tsx");
    expect(d).toContain("<LocatorApprovalBanner notice={locatorApprovalNotice(profile.role, profile.locator_status)} />");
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
