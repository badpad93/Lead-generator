import { describe, expect, it } from "vitest";
import { TEN_TEN_TEN } from "./offers";

describe("homepage lead offer", () => {
  it("is the existing 10/10/10 program with the owner-stated terms", () => {
    expect(TEN_TEN_TEN.name).toBe("The 10/10/10 Program");
    expect(TEN_TEN_TEN.terms).toEqual(["$0 down", "No credit check to apply"]);
  });

  it("links straight to the public SBA application and keeps the approval qualifier", () => {
    expect(TEN_TEN_TEN.applyHref).toBe("/financing");
    expect(TEN_TEN_TEN.disclaimer).toBe("SBA financing through our lending partner. Subject to lender approval.");
  });

  it("labels the link and limits the no-credit-check subtitle to pre-qualification", () => {
    expect(TEN_TEN_TEN.applyLabel).toBe("Start Your Financing Application");
    expect(TEN_TEN_TEN.applySubtitle).toBe("No credit check required");
    expect(TEN_TEN_TEN.applySubtitleContext).toBe("Applies to initial SBA pre-qualification only.");
  });
});
