import { test, expect, signIn, email, outbox } from "../support";
import { PASSWORD } from "../fixtures/personas.mjs";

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

// S4-01E: an existing account without its contact details completes them
// before protected pages, whatever its age or provider (replaces the
// Sprint 2 "no global gate" behaviour). Covered in depth in 22-mandatory-contact.
test("an older account without an address completes its details before its home", async ({ page, blockedRequests: _blocked }) => {
  await page.goto("/login?redirect=%2Fdashboard");
  await page.getByPlaceholder("you@example.com").fill(email("legacyIncomplete"));
  await page.getByPlaceholder("Enter your password").fill(PASSWORD);
  await page.locator('button[type="submit"]').first().click();
  await expect(page).toHaveURL(/\/complete-account\?next=%2Fdashboard/);
  await expect(page.getByRole("heading", { name: "Complete Your Account" })).toBeVisible();
});

test("password recovery requests a reset email for that address only (captured, never sent)", async ({ page, request, blockedRequests: _blocked }) => {
  await page.goto("/forgot-password");
  await page.locator('input[type="email"]').fill(email("operator"));
  await page.locator('button[type="submit"]').first().click();
  await expect.poll(async () => (await outbox(request)).filter((m) => m.kind === "recovery").map((m) => m.to)).toEqual([email("operator")]);
});
