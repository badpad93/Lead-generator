import { describe, it, expect } from "vitest";
import { decodeDraft, encodeDraft, resumeSignInHref } from "./financingDraft";

describe("ONB-06 financing draft", () => {
  it("keeps the answers but never the date of birth", () => {
    const raw = encodeDraft({ fullName: "Synthetic Applicant", creditRange: "750+", dob: "1990-01-01", date_of_birth: "1990-01-01" }, 1000);
    expect(raw).not.toContain("1990");
    expect(decodeDraft(raw, 2000)).toEqual({ fullName: "Synthetic Applicant", creditRange: "750+" });
  });

  it("expires after two hours and ignores junk", () => {
    const raw = encodeDraft({ fullName: "A" }, 0);
    expect(decodeDraft(raw, 2 * 60 * 60 * 1000 + 1)).toBeNull();
    expect(decodeDraft("{not json", 0)).toBeNull();
    expect(decodeDraft(JSON.stringify({ v: 2, at: 0, fields: {} }), 0)).toBeNull();
    expect(decodeDraft(null)).toBeNull();
  });

  it("drops oversized and non-text values", () => {
    expect(decodeDraft(encodeDraft({ fullName: "x".repeat(201), phone: 5 }, 0), 0)).toEqual({});
  });

  it("sends the applicant to sign in and back to the same financing link", () => {
    const href = resumeSignInHref("?machine=abc");
    expect(href.startsWith("/login?redirect=")).toBe(true);
    expect(decodeURIComponent(href.split("=").slice(1).join("="))).toBe("/financing?machine=abc&resume=1");
  });
});
