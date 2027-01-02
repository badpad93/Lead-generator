import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const m = vi.hoisted(() => ({
  from: vi.fn(), insert: vi.fn(), update: vi.fn(),
  getActiveTemplate: vi.fn(), createInvoice: vi.fn(), sendInvoiceEmail: vi.fn(), getInvoice: vi.fn(),
  getUserIdFromRequest: vi.fn(), buildCoffeeLines: vi.fn(),
}));
vi.mock("@/lib/supabaseAdmin", () => ({ supabaseAdmin: { from: m.from } }));
vi.mock("@/lib/apiAuth", () => ({ getUserIdFromRequest: m.getUserIdFromRequest }));
vi.mock("@/lib/placementAgreements", () => ({ getActiveTemplate: m.getActiveTemplate }));
vi.mock("@/lib/quickbooks", () => ({
  createInvoice: m.createInvoice, sendInvoiceEmail: m.sendInvoiceEmail, getInvoice: m.getInvoice,
}));
vi.mock("@/lib/smartCoolerCheckout", () => ({
  deliveryFeeCents: () => 37500, HAUL_AWAY_CENTS: 25000, BREWER_SHIPPING_CENTS: 9900,
  parseCoffeeItems: () => [], buildCoffeeLines: m.buildCoffeeLines,
}));

import { POST } from "./route";
const base = {
  full_name: "Synthetic Buyer", email: "buyer@example.test",
  delivery_address: "1 Synthetic Way", delivery_city: "Austin", delivery_state: "TX", delivery_zip: "78701",
};
const current = { version: 5, content_html: "<p>Five Hundred Dollars ($500.00) per brewer per month</p>" };
const old = { version: 3, content_html: "<p>One Thousand Dollars ($1,000.00) per machine per month</p>" };
const coffee = (v: number) => ({
  coffee_requested: true,
  coffee: { fol_template_version: v, fol_signature: "Synthetic Buyer",
    acks: { coffee_ack_exclusive_supply: true, coffee_ack_minimum_purchase: true, coffee_ack_shipping_service_return: true } },
});
const submit = (body: object) => POST(
  new NextRequest("http://localhost/api/smart-coolers/machines/synthetic/checkout", {
    method: "POST", body: JSON.stringify(body),
  }), { params: Promise.resolve({ id: "synthetic" }) },
);

beforeEach(() => {
  vi.clearAllMocks();
  const select = vi.fn().mockReturnValue({ eq: () => ({ maybeSingle: async () => ({ data: { id: "synthetic", name: "Synthetic Cooler", price_cents: 500000, active: true } }) }) });
  m.insert.mockReturnValue({ select: () => ({ single: async () => ({ data: { id: "purchase" } }) }) });
  m.update.mockReturnValue({ eq: async () => ({}) });
  m.from.mockReturnValue({ select, insert: m.insert, update: m.update });
  m.getActiveTemplate.mockResolvedValue(current);
  m.getUserIdFromRequest.mockResolvedValue(null);
  m.buildCoffeeLines.mockResolvedValue({ lines: [], items: [], totalCents: 0 });
  m.createInvoice.mockResolvedValue({ Id: "synthetic-invoice" });
  m.getInvoice.mockResolvedValue({ InvoiceLink: "https://example.test/invoice" });
});

describe("coffee contract cutover before any payment work", () => {
  it("refuses old active template before any purchase, invoice or email", async () => {
    m.getActiveTemplate.mockResolvedValue(old);
    expect((await submit({ ...base, ...coffee(3) })).status).toBe(503);
    expect(m.insert).not.toHaveBeenCalled();
    expect(m.createInvoice).not.toHaveBeenCalled();
    expect(m.sendInvoiceEmail).not.toHaveBeenCalled();
  });
  it("refuses a stale submitted version before any purchase or invoice", async () => {
    expect((await submit({ ...base, ...coffee(3) })).status).toBe(409);
    expect(m.insert).not.toHaveBeenCalled();
    expect(m.createInvoice).not.toHaveBeenCalled();
  });
  it("current terms preserve existing QuickBooks invoice math", async () => {
    expect((await submit({ ...base, ...coffee(5) })).status).toBe(200);
    expect(m.createInvoice).toHaveBeenCalledTimes(1);
    expect(m.createInvoice.mock.calls[0][0].lineItems.map((line: { amount: number }) => line.amount)).toEqual([5000, 375, 99]);
    expect(m.insert.mock.calls[1][0].fol_template_version).toBe(5);
  });
  it("machine-only purchase is unaffected even with no current coffee template", async () => {
    m.getActiveTemplate.mockResolvedValue(null);
    expect((await submit(base)).status).toBe(200);
    expect(m.getActiveTemplate).not.toHaveBeenCalled();
    expect(m.createInvoice.mock.calls[0][0].lineItems.map((line: { amount: number }) => line.amount)).toEqual([5000, 375]);
  });
});
