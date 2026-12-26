import { test, expect } from "../support";

// Guest: public discovery pages work signed out; account areas require sign-in.
const PUBLIC_PAGES = ["/", "/machines-for-sale", "/browse-operators", "/smart-coolers", "/request-location", "/login", "/signup", "/forgot-password", "/financing"];

for (const path of PUBLIC_PAGES) {
  test(`guest can open ${path}`, async ({ page, blockedRequests: _blocked }) => {
    const res = await page.goto(path);
    expect(res?.status(), `${path} status`).toBeLessThan(500);
    await expect(page.locator("body")).not.toContainText("Application error");
  });
}

for (const path of ["/dashboard", "/admin", "/sales", "/tools/lead-generator"]) {
  test(`guest is sent to sign-in from ${path}`, async ({ page, blockedRequests: _blocked }) => {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login/);
  });
}
