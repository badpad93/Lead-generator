import { test, expect, signIn } from "../support";

// Owner decision B4: the free Lead Generator is for approved locators only.
test("approved locator can open the Lead Generator", async ({ page, blockedRequests: _blocked }) => {
  await signIn(page, "approvedLocator", "/tools/lead-generator");
  await expect(page).toHaveURL(/\/tools\/lead-generator/);
});

test("pending locator is sent to the dashboard and told the account is under review", async ({ page, blockedRequests: _blocked }) => {
  await signIn(page, "pendingLocator", "/tools/lead-generator");
  await expect(page).toHaveURL(/\/dashboard/);
  await expect(page.getByText("Account Under Review").first()).toBeVisible();
});

test("rejected locator is sent to the dashboard and told the application was not approved", async ({ page, blockedRequests: _blocked }) => {
  await signIn(page, "rejectedLocator", "/tools/lead-generator");
  await expect(page).toHaveURL(/\/dashboard/);
  await expect(page.getByText("Locator Application Not Approved").first()).toBeVisible();
});
