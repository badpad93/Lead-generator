import { describe, expect, it } from "vitest";
import { APPROVED_BOOKING_URL } from "@/lib/outreach/config";
import { CONSULTATION_LABEL, consultationHref, PILOT_CAMPAIGN } from "./consultation";

describe("homepage consultation booking", () => {
  const pilot = { utm_medium: "paid_social", utm_campaign: PILOT_CAMPAIGN };
  it("has the approved direct, public founder booking link and CTA", () => {
    expect(CONSULTATION_LABEL).toBe("Book a Free Consultation");
    expect(consultationHref()).toBe(APPROVED_BOOKING_URL);
    expect(new URL(consultationHref()).hostname).toBe("calendly.com");
  });
  it.each([["linkedin", "apex_dark"], ["meta", "vc_green"]])(
    "preserves approved %s / %s pilot tags only",
    (source, creative) => {
      const href = consultationHref({
        ...pilot, utm_source: source, utm_content: creative,
        email: "private@example.test", utm_term: "private", fbclid: "sensitive",
        next: "https://example.test", token: "private",
      });
      const url = new URL(href);
      expect(url.origin + url.pathname).toBe(APPROVED_BOOKING_URL);
      expect(Object.fromEntries(url.searchParams)).toEqual({
        utm_source: source, ...pilot, utm_content: creative,
      });
    },
  );
  it("rejects unknown or ambiguous attribution and does not forward query data", () => {
    expect(consultationHref({ ...pilot, utm_source: ["linkedin", "meta"] })).toBe(APPROVED_BOOKING_URL);
    expect(consultationHref({ ...pilot, utm_source: "unknown" })).toBe(APPROVED_BOOKING_URL);
    expect(consultationHref({ ...pilot, utm_source: "meta", utm_campaign: "other" })).toBe(APPROVED_BOOKING_URL);
    expect(consultationHref({ ...pilot, utm_source: "meta", utm_medium: ["paid_social", "paid_social"] })).toBe(APPROVED_BOOKING_URL);
    expect(new URL(consultationHref({ ...pilot, utm_source: "meta", utm_content: "private@example.test" })).searchParams.has("utm_content")).toBe(false);
  });
});
