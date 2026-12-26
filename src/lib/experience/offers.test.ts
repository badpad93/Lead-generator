import { describe, expect, it } from "vitest";
import { TEN_TEN_TEN } from "./offers";

describe("homepage lead offer", () => {
  it("is the existing 10/10/10 program with the owner-stated terms", () => {
    expect(TEN_TEN_TEN.name).toBe("The 10/10/10 Program");
    expect(TEN_TEN_TEN.terms).toEqual(["$0 down", "No credit check to apply"]);
  });

  it("links straight to the public SBA application and keeps the approval qualifier", () => {
    expect(TEN_TEN_TEN.applyHref).toBe("/financing");
    expect(TEN_TEN_TEN.disclaimer).toMatch(/Subject to lender approval/);
  });
});
