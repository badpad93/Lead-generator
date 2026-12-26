import { test, expect, signIn, email, outbox } from "../support";

test("login with a wrong password is refused with a message", async ({ page, blockedRequests: _blocked }) => {
  await page.goto("/login");
  await page.getByPlaceholder("you@example.com").fill(email("operator"));
  await page.getByPlaceholder("Enter your password").fill("wrong-password");
  await page.locator('button[type="submit"]').first().click();
  await expect(page.getByText(/invalid/i)).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
});

test("established operator signs in and reaches the dashboard", async ({ page, blockedRequests: _blocked }) => {
  await signIn(page, "operator");
  await expect(page).toHaveURL(/\/dashboard/);
});

test("new operator with an incomplete profile is asked to complete it", async ({ page, blockedRequests: _blocked }) => {
  await signIn(page, "newOperator");
  await expect(page).toHaveURL(/\/complete-profile/);
});

test("password recovery requests a reset email for that address only (captured, never sent)", async ({ page, request, blockedRequests: _blocked }) => {
  await page.goto("/forgot-password");
  await page.locator('input[type="email"]').fill(email("operator"));
  await page.locator('button[type="submit"]').first().click();
  await expect.poll(async () => (await outbox(request)).filter((m) => m.kind === "recovery").map((m) => m.to)).toEqual([email("operator")]);
});
