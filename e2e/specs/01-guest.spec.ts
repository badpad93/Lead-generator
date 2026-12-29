import { test, expect } from "../support";

// Guest: public discovery pages work signed out; account areas require sign-in.
// S4-01B: /financing and /request-location moved behind an account (their
// public service pages stay); they are covered by the bounce test below.
const PUBLIC_PAGES = ["/", "/machines-for-sale", "/browse-operators", "/smart-coolers", "/services/financing", "/services/location-services", "/login", "/signup", "/forgot-password"];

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

for (const [path, intent] of [["/financing", "financing"], ["/request-location", "location-services"]] as const) {
  test(`guest is sent to the signup wizard from ${path}, destination kept`, async ({ page, blockedRequests: _blocked }) => {
    await page.goto(path);
    const url = new URL(page.url());
    expect(url.pathname).toBe("/signup");
    expect(url.searchParams.get("intent")).toBe(intent);
    expect(url.searchParams.get("next")).toBe(path);
    await expect(page.getByTestId("onboarding-wizard")).toBeVisible();
  });
}
