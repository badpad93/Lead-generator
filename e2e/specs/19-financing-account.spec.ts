import { test, expect, signIn, email, type PersonaKey } from "../support";
import type { Page } from "@playwright/test";
import { PASSWORD } from "../fixtures/personas.mjs";

// The SBA pre-qualification wizard (Sprint 2) moved here from
// 11-experience.spec.ts in S4-01B, when the application began to need an
// account: the same validation, review, posting and draft-recovery checks,
// starting signed in. Synthetic data only.

const DESKTOP = { width: 1440, height: 900 };
const APPLICANT: PersonaKey = "operator";

/** The session ends before submit: cookies are gone and the API sees no token. */
async function endSession(page: Page) {
  await page.context().clearCookies();
  await page.route("**/api/financing", async (route) => {
    const headers = { ...route.request().headers() };
    delete headers.authorization;
    delete headers.cookie;
    await route.continue({ headers });
  });
}

test.describe("SBA financing wizard", () => {
  test.use({ viewport: DESKTOP });

  // S4-01B: the application is account-only, so the applicant signs in
  // first; the wizard behavior checked here is unchanged.
  test("the SBA wizard validates, keeps answers through review and posts only on final submit", async ({ page, blockedRequests: _blocked }) => {
    const posts: Array<Record<string, unknown>> = [];
    page.on("request", (r) => void (r.method() === "POST" && new URL(r.url()).pathname === "/api/financing" && posts.push(r.postDataJSON())));
    await signIn(page, APPLICANT, "/financing");
    await expect(page).toHaveURL(/\/financing$/);
    await expect(page.getByLabel("Email *")).toHaveValue(email(APPLICANT));
    const heading = (name: string) => page.getByRole("heading", { name, exact: true });
    const press = async (name: string) => {
      await page.getByRole("button", { name, exact: true }).focus();
      await page.keyboard.press("Enter");
    };
    const fullName = page.getByLabel("Full Name *");
    const emailInput = page.getByLabel("Email *");
    await expect(page.getByText("Step 1 of 4: About you")).toBeVisible();
    await expect(page.getByLabel("Credit Score Range")).toBeHidden();
    await fullName.fill("   ");
    await emailInput.fill("not-an-email");
    await press("Continue");
    await expect(fullName).toBeFocused();
    await expect(fullName).toHaveAccessibleDescription("Enter your full name.");
    await expect(emailInput).toHaveAttribute("aria-invalid", "true");

    await fullName.fill(" Synthetic Applicant ");
    await emailInput.fill("e2e+wizard@example.test");
    await page.getByLabel("Phone *").fill("512-555-0142");
    await emailInput.press("Enter");
    await expect(page.getByText("Step 1 of 4: About you")).toBeVisible();
    await press("Continue");
    await expect(heading("Financial profile")).toBeFocused();
    await page.getByLabel("Any outstanding tax liens?").selectOption("no");
    await press("Back");
    await expect(heading("About you")).toBeFocused();
    await expect(fullName).toHaveValue(" Synthetic Applicant ");
    await press("Continue");
    await expect(page.getByLabel("Any outstanding tax liens?")).toHaveValue("no");
    await press("Continue");

    await expect(heading("Background and declarations")).toBeFocused();
    await press("Continue");
    const boxes = page.getByRole("checkbox");
    await expect(boxes.first()).toBeFocused();
    await expect(boxes.first()).toHaveAttribute("aria-invalid", "true");
    await boxes.first().check();
    await boxes.nth(1).check();
    await press("Continue");

    await expect(heading("Review and submit")).toBeFocused();
    const profile = page.getByRole("region", { name: "Financial profile" });
    await expect(profile.locator("dl > div", { hasText: "tax liens" }).locator("dd")).toHaveText("No");
    await expect(profile.locator("dl > div", { hasText: "bankruptcy" }).locator("dd")).toHaveText("Not answered");
    await press("Edit Financial profile");
    await expect(heading("Financial profile")).toBeFocused();
    await page.getByLabel("Annual Income").fill(" $75,000 ");
    await press("Return to review");
    await expect(heading("Review and submit")).toBeFocused();
    await expect(profile).toContainText("$75,000");
    expect(posts).toHaveLength(0);
    await press("Submit Pre-Qualification Application");
    await expect(page.getByRole("heading", { name: "Application Submitted" })).toBeVisible();
    expect(posts).toEqual([{
      full_name: "Synthetic Applicant", email: "e2e+wizard@example.test", phone: "512-555-0142",
      date_of_birth: null, citizenship_status: null, credit_score_range: null, net_worth_range: null,
      annual_income: "$75,000", has_verifiable_income: false, has_tax_liens: false, has_bankruptcy: false, has_judgments: false,
      has_felony: false, has_legal_actions: false, has_federal_debt: false, agreed_provide_docs: true, agreed_accurate_info: true,
    }]);
  });

  // S4-01B: guests can no longer start the form, so the draft now covers a
  // session that ends before submit (cookies cleared, token refused).
  test("the SBA wizard restores a draft after sign-in without the date of birth or attestations", async ({ page, blockedRequests: _blocked }) => {
    const query = "quote=synthetic-quote&plan=synthetic-plan&machine=11111111-2222-4333-8444-555555555555";
    await signIn(page, APPLICANT, `/financing?${query}`);
    await expect(page).toHaveURL(`/financing?${query}`);
    const next = page.getByRole("button", { name: "Continue", exact: true });
    await page.getByLabel("Full Name *").fill("Synthetic Operator");
    await page.getByLabel("Email *").fill(email(APPLICANT));
    await page.getByLabel("Phone *").fill("512-555-0150");
    await page.getByLabel("Date of Birth").fill("1990-01-01");
    await next.click();
    await page.getByLabel("Credit Score Range").selectOption("750+");
    await next.click();
    for (const box of await page.getByRole("checkbox").all()) await box.check();
    await next.click();
    await endSession(page);
    await page.getByRole("button", { name: "Submit Pre-Qualification Application" }).click();
    await expect(page.getByText("Please sign in again to submit. Your answers will be waiting for you.")).toBeVisible();
    await page.unroute("**/api/financing");

    await page.getByRole("link", { name: /Sign in to finish your application/ }).click();
    await page.getByPlaceholder("you@example.com").fill(email(APPLICANT));
    await page.getByPlaceholder("Enter your password").fill(PASSWORD);
    await page.locator('button[type="submit"]').first().click();
    await expect(page).toHaveURL(`/financing?${query}&resume=1`);
    await expect(page.getByTestId("financing-restored")).toBeVisible();
    await expect(page.getByLabel("Date of Birth")).toHaveValue("");
    await next.click();
    await expect(page.getByLabel("Credit Score Range")).toHaveValue("750+");
    await next.click();
    for (const box of await page.getByRole("checkbox").all()) await expect(box).not.toBeChecked();
  });
});
