import { test, expect, signIn } from "../support";

// Account-specific navigation: staff areas only for staff, admin only for admins.
test("administrator can open the admin area", async ({ page, blockedRequests: _blocked }) => {
  await signIn(page, "admin", "/admin");
  await expect(page).toHaveURL(/\/admin/);
});

for (const key of ["operator", "supplier", "coffeeCustomer", "approvedLocator"] as const) {
  test(`${key} cannot stay in the admin area`, async ({ page, blockedRequests: _blocked }) => {
    await signIn(page, key, "/admin");
    await expect(page).not.toHaveURL(/\/admin(\/|$)/);
  });
}

test("sales leadership can open the sales workspace", async ({ page, blockedRequests: _blocked }) => {
  await signIn(page, "salesLeader", "/sales");
  await expect(page).toHaveURL(/\/sales/);
});

for (const key of ["operator", "supplier"] as const) {
  test(`${key} cannot stay in the sales workspace`, async ({ page, blockedRequests: _blocked }) => {
    await signIn(page, key, "/sales");
    await expect(page).not.toHaveURL(/\/sales(\/|$)/);
  });
}

// REV-02: the old "become featured" page cannot sell anything any more.
test("old featured-subscription links land on the operator directory", async ({ page, blockedRequests: _blocked }) => {
  await signIn(page, "operator", "/become-featured");
  await expect(page).toHaveURL(/\/browse-operators/);
  await expect(page.locator("body")).not.toContainText("$29.99");
});
