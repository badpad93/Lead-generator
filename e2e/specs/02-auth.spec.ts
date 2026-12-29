import { test, expect, signIn, email, id, outbox, fillSignupContact, mockState, MOCK, SIGNUP_CONTACT } from "../support";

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

// Sprint 2: contact details are collected when a step needs them, not by a
// global gate, so an account without an address reaches its home.
test("new operator without an address reaches their home, not a profile gate", async ({ page, blockedRequests: _blocked }) => {
  await signIn(page, "newOperator");
  await expect(page).toHaveURL(/\/dashboard/);
  await expect(page.getByTestId("personal-home")).toHaveAttribute("data-kind", "operator");
});

test("password recovery requests a reset email for that address only (captured, never sent)", async ({ page, request, blockedRequests: _blocked }) => {
  await page.goto("/forgot-password");
  await page.locator('input[type="email"]').fill(email("operator"));
  await page.locator('button[type="submit"]').first().click();
  await expect.poll(async () => (await outbox(request)).filter((m) => m.kind === "recovery").map((m) => m.to)).toEqual([email("operator")]);
});

// S4-01B: the recovery step is now wizard step 2 ("Tell Us a Little About
// Yourself" / "Complete My Account"); the behavior checked is unchanged.
test("restored native signup session resumes required contact before the original login destination", async ({ page, request, blockedRequests: _blocked }) => {
  // Only the isolated mock auth service issues this synthetic provider identity.
  const updated = await request.put(`${MOCK}/auth/v1/admin/users/${id("newOperator")}`, {
    data: { app_metadata: { provider: "google", providers: ["google"] } },
  });
  expect(updated.ok()).toBeTruthy();
  // Use mock sign-in to establish actual SSR session cookies, then revisit login.
  await signIn(page, "newOperator");
  await page.goto("/login?redirect=%2Ffinancing");
  await expect(page.getByRole("heading", { name: "Tell Us a Little About Yourself" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Tell Us a Little About Yourself" })).toBeVisible();
  await fillSignupContact(page);
  await page.route("**/api/auth/signup-lead", (route) => route.fulfill({ status: 503, body: "{}" }));
  await page.getByRole("button", { name: "Complete My Account" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "couldn't save" })
  ).toBeVisible();
  await expect(page).toHaveURL(/\/login\?/);
  await page.unroute("**/api/auth/signup-lead");
  await page.getByRole("button", { name: "Complete My Account" }).click();
  await expect(page).toHaveURL(/\/financing$/);
  const profiles = await mockState(request, "profiles");
  expect(profiles.find((p) => p.id === id("newOperator"))).toMatchObject(SIGNUP_CONTACT);
  await page.goto("/login?redirect=%2Ffinancing");
  await expect(page).toHaveURL(/\/financing$/);
});
