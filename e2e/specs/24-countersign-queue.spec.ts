import { test, expect, signIn, tokenFor, MOCK, id } from "../support";
import type { APIRequestContext } from "@playwright/test";

// Agreements waiting for the company's countersignature must be reachable
// from the admin screens, not only from the notification email.

const uuid = (n: number) => `30000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

async function seedAgreements(request: APIRequestContext) {
  const provider = (n: number, agreement_type: string, status: string) => ({
    id: uuid(n), user_id: id("operator"), agreement_type, status, created_at: "2027-01-01T00:00:00.000Z",
  });
  await request.post(`${MOCK}/rest/v1/user_agreements`, {
    data: [
      provider(1, "placement_provider", "provider_signed_pending_company_countersign"),
      provider(2, "placement_provider", "provider_signed_pending_company_countersign"),
      provider(3, "coffee_supply", "provider_signed_pending_company_countersign"),
      provider(4, "coffee_supply", "fully_executed"),
    ],
  });
  const crm = (n: number, agreement_status: string, apex_signed_at: string | null) => ({
    id: uuid(10 + n), agreement_type: "machine_purchase", agreement_status, apex_signed_at,
    operator_signed_at: "2027-01-01T00:00:00.000Z", created_by: id("admin"), created_at: "2027-01-01T00:00:00.000Z",
  });
  await request.post(`${MOCK}/rest/v1/purchase_agreements`, {
    data: [crm(1, "partially_signed", null), crm(2, "signed", "2027-01-01T01:00:00.000Z")],
  });
}

test("the admin panel lists every queue with an agreement waiting, and links to it", async ({ page, request, blockedRequests: _blocked }) => {
  await seedAgreements(request);
  await signIn(page, "admin", "/admin");
  const banner = page.getByTestId("countersign-queue-banner");
  await expect(banner).toContainText("4 agreements need the company's countersignature");
  await expect(banner.getByRole("link", { name: /Placement provider agreements\s*2/ })).toHaveAttribute("href", "/admin/marketplace/agreements");
  await expect(banner.getByRole("link", { name: /Coffee supply agreements\s*1/ })).toHaveAttribute("href", "/admin/coffee/agreements");
  await expect(banner.getByRole("link", { name: /Machine purchase agreements\s*1/ })).toHaveAttribute("href", "/sales/agreements?status=partially_signed&type=machine_purchase");
  await expect(banner.getByRole("link", { name: /Location placement/ })).toHaveCount(0);
  await page.screenshot({ path: "e2e/results/24-admin-countersign-banner.png" });

  const listRequest = page.waitForRequest((r) => r.url().includes("/api/sales/agreements?"));
  await banner.getByRole("link", { name: /Machine purchase agreements/ }).click();
  const url = new URL((await listRequest).url());
  expect(url.searchParams.get("status")).toBe("partially_signed");
  expect(url.searchParams.get("type")).toBe("machine_purchase");
  await expect(page.getByRole("button", { name: "Partially Signed" })).toHaveClass(/bg-green-100/);
});

test("the marketplace menu and the coffee page link to their countersign queues", async ({ page, blockedRequests: _blocked }) => {
  await signIn(page, "admin", "/admin/marketplace/partners");
  await page.getByRole("link", { name: "Agreements" }).click();
  await expect(page).toHaveURL(/\/admin\/marketplace\/agreements$/);
  await page.goto("/admin/coffee");
  await expect(page.getByRole("link", { name: "Supply Agreements" })).toHaveAttribute("href", "/admin/coffee/agreements");
});

test("nothing is shown when no agreement is waiting", async ({ page, blockedRequests: _blocked }) => {
  await signIn(page, "admin", "/admin");
  await expect(page.getByRole("heading", { name: "Admin Panel" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect(page.getByTestId("countersign-queue-banner")).toHaveCount(0);
});

test("the counts are for admins only", async ({ request }) => {
  for (const key of ["salesLeader", "salesRep", "operator"] as const) {
    const res = await request.get("/api/admin/agreements/countersign-queue", { headers: { Authorization: `Bearer ${await tokenFor(request, key)}` } });
    expect(res.status(), key).toBe(403);
  }
  expect((await request.get("/api/admin/agreements/countersign-queue")).status()).toBe(403);
});
