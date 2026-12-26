import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/supabaseAdmin", () => ({ supabaseAdmin: {} }));
import { channelFromNotes, clampDays, summarize } from "./conversionMetrics";

describe("ANA-01 conversion report", () => {
  it("reads the first-touch channel from lead notes", () => {
    expect(channelFromNotes("Registered via email as operator. Source: utm_source=Google · landing=/")).toBe("google");
    expect(channelFromNotes("Source: referrer=www.bing.com · landing=/financing")).toBe("www.bing.com");
    expect(channelFromNotes("Source: referrer=direct · landing=/")).toBe("direct");
    expect(channelFromNotes(null)).toBe("unknown");
  });

  it("counts registrations, verification, locator states and leads", () => {
    const r = summarize(30, "t",
      [
        { role: "operator", email_verified: true, locator_status: null },
        { role: "locator", email_verified: false, locator_status: "approved" },
        { role: "locator", email_verified: true, locator_status: null },
      ],
      [{ source: "website_signup", notes: "utm_source=newsletter" }, { source: "request-location", notes: null }],
    );
    expect(r.registrations).toEqual({ total: 3, verified: 2, byRole: { operator: 1, locator: 2 } });
    expect(r.locators).toEqual({ approved: 1, pending_approval: 1 });
    expect(r.leads).toEqual({ total: 2, bySource: { website_signup: 1, "request-location": 1 }, byChannel: { newsletter: 1, unknown: 1 } });
  });

  it("limits the period to 1..365 days, default 30", () => {
    expect(clampDays("90")).toBe(90);
    for (const v of [null, "0", "-3", "1000", "abc", "1.5"]) expect(clampDays(v)).toBe(30);
  });
});
