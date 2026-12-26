import { describe, it, expect } from "vitest";
import { attributionFromCookieHeader, attributionSummary, captureFromLanding, sanitizeAttribution, serializeAttribution } from "./attribution";

const NOW = new Date("2026-12-26T00:00:00Z");

describe("first-touch attribution", () => {
  it("captures UTM tags, click id, landing page and an external referrer", () => {
    const a = captureFromLanding("https://vendingconnector.com/financing?utm_source=google&utm_medium=cpc&gclid=abc", "https://www.google.com/search", NOW);
    expect(a).toEqual({ utm_source: "google", utm_medium: "cpc", gclid: "abc", referrer: "www.google.com", landing: "/financing", at: NOW.toISOString() });
  });

  it("records the gated page, not the /join bounce, as the landing page", () => {
    const a = captureFromLanding(
      "https://vendingconnector.com/join?utm_source=newsletter&next=%2Fbrowse-requests%3Fstate%3DTX%26utm_source%3Dnewsletter",
      "",
      NOW,
    );
    expect(a).toMatchObject({ utm_source: "newsletter", landing: "/browse-requests" });
    expect(captureFromLanding("https://vendingconnector.com/join?next=%2F%2Fevil.test", "", NOW)).toMatchObject({ landing: "/join" });
  });

  it("records a direct visit when there is no campaign or external referrer", () => {
    const a = captureFromLanding("https://vendingconnector.com/", "https://vendingconnector.com/pricing", NOW);
    expect(a).toMatchObject({ referrer: "direct", landing: "/" });
  });

  it("drops unknown keys, control characters and overlong values", () => {
    const a = sanitizeAttribution({ utm_source: "x\u0000y", evil: "<script>", utm_term: "z".repeat(500) });
    expect(a).toEqual({ utm_source: "xy", utm_term: "z".repeat(200) });
  });

  it("round-trips through the cookie and survives a malformed one", () => {
    const header = `a=1; vc_attr=${serializeAttribution({ utm_source: "newsletter" })}; b=2`;
    expect(attributionFromCookieHeader(header)).toEqual({ utm_source: "newsletter" });
    expect(attributionFromCookieHeader("vc_attr=%7Bnot-json")).toBeNull();
    expect(attributionFromCookieHeader(null)).toBeNull();
  });

  it("summarises for CRM notes without the timestamp", () => {
    expect(attributionSummary({ utm_source: "google", landing: "/", at: "t" })).toBe("utm_source=google · landing=/");
    expect(attributionSummary(null)).toBe("unknown");
  });
});
