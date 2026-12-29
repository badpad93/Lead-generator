import { describe, expect, it } from "vitest";
import {
  latestTimestamp, mapCoffee, mapFinancing, mapListings, mapLocator, mapProfile, mapPurchases, mapSupplier, mapVendingRequests, mapWebsite, mapWorkflows,
} from "./evidenceMappers";

describe("S4-01C evidence mapping (synthetic rows)", () => {
  it("reads only the financing status, linked machine and document flag", () => {
    expect(mapFinancing({ status: "reviewing", machine_listing_id: "m1", completed_pdf_uploaded_at: null, income: "x" })).toEqual({ status: "reviewing", machineId: "m1", documentUploaded: false });
    expect(mapFinancing({ status: "something_else" }).status).toBeNull();
    expect(mapFinancing(undefined)).toEqual({ status: null, machineId: null, documentUploaded: false });
  });

  it("counts only confirmed purchases and equipment-order workflows", () => {
    const workflows = [
      { id: "w1", overall_status: "in_progress", source_type: "machine_listing_purchase" },
      { id: "w2", overall_status: "completed", source_type: "sales_order" },
      { id: "w3", overall_status: "in_progress", source_type: "location_request" },
    ];
    expect(mapPurchases([{ status: "paid" }, { status: "pending" }], [{ status: "completed" }, { status: "failed" }], workflows)).toEqual({ confirmed: 2, openOrders: 1, deliveredOrders: 1 });
  });

  it("surfaces workflows waiting on the customer and the location request", () => {
    const w = mapWorkflows([
      { id: "a", title: "Smart cooler installation", overall_status: "waiting_on_customer", source_type: "agreement" },
      { id: "b", title: "", overall_status: "draft", source_type: "location_request" },
      { id: "c", overall_status: "completed" },
    ]);
    expect(w.attention).toEqual([{ id: "a", title: "Smart cooler installation", status: "waiting_on_customer", href: "/account/workflows/a" }]);
    expect(w).toMatchObject({ open: 1, total: 2, locationRequest: "b" });
  });

  it("maps listing statuses across the three listing tables", () => {
    expect(mapListings(["pending", "pending_verification", "active", "sold", "changes_requested", "rejected", "draft"])).toEqual({
      submitted: 6, pending: 2, changesRequested: 1, live: 1, sold: 1, rejected: 1,
    });
  });

  it("maps vending request, partner, coffee and website statuses", () => {
    expect(mapVendingRequests([{ id: "r2", status: "open" }, { id: "r1", status: "matched" }])).toEqual({ total: 2, open: 1, matched: 1, closed: 0, latestId: "r2" });
    expect(mapLocator("pending", { onboarding_complete: false, agreement_signed_at: "t" }, [{ operator_status: "accepted" }, { operator_status: "pending" }])).toEqual({
      state: "pending", partner: true, partnerOnboarded: false, agreementSigned: true, submissions: 2, decided: 1,
    });
    expect(mapSupplier({ status: "approved", payout_status: "verified" })).toEqual({ status: "approved", payoutReady: true });
    expect(mapSupplier(undefined)).toEqual({ status: null, payoutReady: false });
    expect(mapCoffee({ status: "approved" }, { coffee_agreement_signed: true, coffee_access_enabled: true }, [{ id: "o1", status: "awaiting_payment" }, { id: "o2", status: "cancelled" }])).toEqual({
      applied: true, agreementSigned: true, accessEnabled: true, orders: 1, awaitingPaymentId: "o1",
    });
    expect(mapWebsite([{ id: "x", status: "draft" }, { id: "y", status: "needs_information" }])).toEqual({ draftId: "x", needsInformationId: "y" });
  });

  it("treats a profile as complete only with phone and full address", () => {
    expect(mapProfile({ phone: "512-555-0100", address: "1 Test St", city: "Austin", state: "TX", zip: "78701", company_name: " Synthetic Co " })).toEqual({ complete: true, companyName: true });
    expect(mapProfile({ phone: "512-555-0100" })).toEqual({ complete: false, companyName: false });
    expect(mapProfile(null)).toEqual({ complete: false, companyName: false });
  });

  it("finds the latest timestamp and ignores junk", () => {
    expect(latestTimestamp(["2026-12-01T00:00:00Z", null, "nope", "2026-12-20T00:00:00+00:00", "2026-12-05T00:00:00Z"])).toBe("2026-12-20T00:00:00+00:00");
    expect(latestTimestamp([])).toBeNull();
  });
});
