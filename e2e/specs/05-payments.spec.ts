import { test, expect, tokenFor, mockState } from "../support";

// Owner decision B1: only administrators confirm manual payments.
const ORDER = "20000000-0000-4000-8000-000000000001";

for (const key of ["salesRep", "salesLeader"] as const) {
  for (const action of ["mark_paid", "mark_deposit_paid"]) {
    test(`${key} cannot ${action} on a sales order (server refuses, order unchanged)`, async ({ request, blockedRequests: _blocked }) => {
      const token = await tokenFor(request, key);
      const res = await request.post(`/api/sales/orders/${ORDER}/status`, {
        headers: { Authorization: `Bearer ${token}` },
        data: { action },
      });
      expect(res.status()).toBe(403);
      expect((await res.json()).error).toMatch(/administrator/i);
      const [order] = await mockState<{ payment_status: string }>(request, "sales_orders");
      expect(order.payment_status).toBe("unpaid");
    });
  }
}

test("sales representative keeps access to non-payment actions on their order (the refusal above is the B1 rule)", async ({ request, blockedRequests: _blocked }) => {
  const token = await tokenFor(request, "salesRep");
  const res = await request.post(`/api/sales/orders/${ORDER}/status`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { action: "send_invoice" },
  });
  expect(res.status(), await res.text()).toBeLessThan(300);
  const [order] = await mockState<{ invoice_status: string; payment_status: string }>(request, "sales_orders");
  expect(order.invoice_status).toBe("sent");
  expect(order.payment_status).toBe("unpaid");
});

test("administrator can confirm a manual payment", async ({ request, blockedRequests: _blocked }) => {
  const token = await tokenFor(request, "admin");
  const res = await request.post(`/api/sales/orders/${ORDER}/status`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { action: "mark_paid" },
  });
  expect(res.status(), await res.text()).toBeLessThan(300);
  const [order] = await mockState<{ payment_status: string }>(request, "sales_orders");
  expect(order.payment_status).toBe("paid");
});

test("signed-out callers cannot change order status", async ({ request, blockedRequests: _blocked }) => {
  const res = await request.post(`/api/sales/orders/${ORDER}/status`, { data: { action: "mark_paid" } });
  expect(res.status()).toBe(403);
});
