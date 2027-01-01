import { describe, expect, it } from "vitest";
import { MAX_INQUIRY, inquirySchema, inquiryText } from "./inquiry";
import { toSellerListing } from "./sellerStatus";

describe("inquirySchema", () => {
  it("allows interest without a message, but not an empty question", () => {
    expect(inquirySchema.parse({ kind: "interest" })).toEqual({ kind: "interest", message: "" });
    expect(inquirySchema.safeParse({ kind: "question", message: "   " }).success).toBe(false);
  });
  it("refuses unknown fields, unknown kinds and long messages", () => {
    for (const bad of [{ kind: "interest", price: 1 }, { kind: "offer" }, null, { kind: "question", message: "x".repeat(MAX_INQUIRY + 1) }]) {
      expect(inquirySchema.safeParse(bad).success).toBe(false);
    }
  });
  it("says where the message came from and fits the stored limit of 2,000 characters", () => {
    expect(inquiryText({ kind: "interest", message: "" })).toBe("Vending Trader: interested in this machine.");
    expect(inquiryText({ kind: "question", message: "Does it run?" })).toBe("Vending Trader question: Does it run?");
    expect(inquiryText({ kind: "interest", message: "x".repeat(MAX_INQUIRY) }).length).toBeLessThanOrEqual(2000);
  });
});

describe("toSellerListing", () => {
  const row = { id: "m1", title: "AP 113", status: "active", asking_price: "1400", city: "Austin", state: "TX", condition: "good" };
  it("links a live machine to the marketplace it is in", () => {
    expect(toSellerListing(row)).toMatchObject({ status: "Published", tone: "live", price: 1400, place: "Austin, TX", href: "/vending-trader/m1" });
    expect(toSellerListing({ ...row, condition: "new" }).href).toBe("/machines-for-sale/m1");
  });
  it.each([["pending", "In review"], ["rejected", "Not approved"], ["sold", "Sold"], ["something_else", "In review"]])("reads %s as %s, with no live page", (status, label) => {
    expect(toSellerListing({ ...row, status, asking_price: null })).toMatchObject({ status: label, href: null, price: null });
  });
});
