import { test, expect, signIn, mockState, fillSignupAddress, SIGNUP_CONTACT } from "../support";
import { PASSWORD } from "../fixtures/personas.mjs";

// Sprint 3: Get Locations, Get Vending and Become a Locator route people
// into the existing workflows without changing any of them. Synthetic data only.

const LOCATOR = { first: "Synthetic", last: "Scout", email: "e2e+scout@example.test" };
type Profile = { email: string; role: string; locator_status?: string | null };

const PRIMARY = { browse: "Browse the marketplace", leads: "See open requests", assistance: "Request assistance", locator: "Hire a locator" } as const;
const PREVIEW = "Preview location opportunities";

test("the three journeys are public and reachable from the homepage and navigation", async ({ page, blockedRequests: _blocked }) => {
  await page.goto("/");
  await expect(page.getByTestId("home-hub-operators")).toHaveAttribute("href", "/get-locations");
  await expect(page.getByTestId("home-hub-businesses")).toHaveAttribute("href", "/get-vending");
  await expect(page.getByTestId("home-hub-partners")).toHaveAttribute("href", "/become-a-locator");

  for (const [path, title, options] of [["/get-locations", "Get Locations", 4], ["/get-vending", "Get Vending", 4], ["/become-a-locator", "Become a Locator", 2]] as const) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(page.locator('[data-testid^="journey-option-"]')).toHaveCount(options);
    await expect(page.getByTestId("journey-signup")).toBeVisible();
  }
});

test("operator location journey: four existing ways in, each to its own page", async ({ page, blockedRequests: _blocked }) => {
  await page.goto("/get-locations");
  const href = (id: keyof typeof PRIMARY) => page.getByTestId(`journey-option-${id}`).getByRole("link", { name: PRIMARY[id], exact: true });
  const preview = page.getByRole("link", { name: PREVIEW, exact: true });
  await expect(href("browse")).toHaveAttribute("href", "/marketplace");
  await expect(href("leads")).toHaveAttribute("href", "/browse-requests");
  await expect(href("assistance")).toHaveAttribute("href", "/request-location");
  await expect(href("locator")).toHaveAttribute("href", "/locators");
  await expect(page.getByTestId("journey-section-good-to-know")).toContainText("not a guaranteed placement");

  // Gated workflows ask a signed-out visitor to create an account first and
  // keep the destination. S4-01B: location assistance is now one of them.
  await href("assistance").click();
  await expect(page).toHaveURL(/\/signup\?intent=location-services&next=%2Frequest-location$/);
  await page.goto("/get-locations");
  await href("leads").click();
  await expect(page).toHaveURL(/(redirect|next)=%2Fbrowse-requests/);

  await signIn(page, "operator");
  await page.goto("/get-locations");
  await expect(page.getByTestId("journey-signup"), "no signup prompt once signed in").toHaveCount(0);
  await expect(preview, "no guest preview once signed in").toHaveCount(0);
  await href("leads").click();
  await expect(page).toHaveURL(/\/browse-requests$/);
});

test("guest preview of location opportunities is secondary and needs no sign-in", async ({ page, blockedRequests: _blocked }) => {
  for (const path of ["/get-vending", "/become-a-locator"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("link", { name: PREVIEW, exact: true })).toHaveCount(0);
  }

  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/get-locations");
  const card = page.getByTestId("journey-option-leads");
  const primary = card.getByRole("link", { name: PRIMARY.leads, exact: true });
  const preview = card.getByRole("link", { name: PREVIEW, exact: true });
  await expect(page.getByRole("link", { name: PREVIEW, exact: true })).toHaveCount(1);
  await expect(preview).toHaveAttribute("href", "/explore#locations");

  // Both links fit a narrow screen, the preview below the primary CTA.
  const cardBox = (await card.boundingBox())!;
  const primaryBox = (await primary.boundingBox())!;
  const previewBox = (await preview.boundingBox())!;
  expect(previewBox.y).toBeGreaterThanOrEqual(primaryBox.y + primaryBox.height);
  for (const box of [primaryBox, previewBox]) {
    expect(box.x).toBeGreaterThanOrEqual(cardBox.x);
    expect(box.x + box.width).toBeLessThanOrEqual(cardBox.x + cardBox.width);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

  // Next in keyboard order after the primary CTA, with a visible focus outline.
  await primary.focus();
  await page.keyboard.press("Tab");
  await expect(preview).toBeFocused();
  await expect(preview).toHaveCSS("outline-style", "solid");
  await expect(preview).toHaveCSS("outline-width", "2px");

  await preview.click();
  await expect(page).toHaveURL(/\/explore#locations$/);
  await expect(page.locator("#locations")).toBeVisible();
  await expect(page.locator("#locations")).toBeInViewport();
});

test("business vending journey reaches the existing request form", async ({ page, blockedRequests: _blocked }) => {
  await signIn(page, "business");
  await page.goto("/get-vending");
  await expect(page.getByTestId("journey-option-coffee")).toContainText("approved automatically");
  await page.getByTestId("journey-option-request").getByRole("link", { name: "Post a request" }).click();
  await expect(page).toHaveURL(/\/post-request$/);
  await expect(page.getByRole("heading", { name: "Post a Vending Request" })).toBeVisible();
});

test("locator recruitment signs up a locator who still needs approval", async ({ page, request, blockedRequests: _blocked }) => {
  await page.goto("/become-a-locator");
  for (const text of ["W-9", "Placement Provider Agreement", "Typical turnaround is one business day"]) {
    await expect(page.locator("main")).toContainText(text);
  }
  await expect(page.getByTestId("journey-signup")).toHaveAttribute("href", "/signup?intent=locators&next=%2Fplacement");
  await page.getByTestId("journey-signup").click();
  // S4-01B: the same fields over two wizard steps.
  await expect(page.getByTestId("onboarding-wizard")).toContainText("Create your free account to get started as a Vending Connector locator.");
  await page.getByLabel("First name").fill(LOCATOR.first);
  await page.getByLabel("Last name").fill(LOCATOR.last);
  await page.getByLabel("Email").fill(LOCATOR.email);
  await page.getByLabel("Phone number").fill(SIGNUP_CONTACT.phone);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await fillSignupAddress(page);
  await page.getByRole("button", { name: "Create My Free Account" }).click();
  await expect(page).toHaveURL(/\/check-email/);

  const profile = (await mockState<Profile>(request, "profiles")).find((p) => p.email === LOCATOR.email);
  expect(profile?.role).toBe("locator");
  expect(profile?.locator_status ?? "pending_approval", "approval is never granted automatically").not.toBe("approved");
});
