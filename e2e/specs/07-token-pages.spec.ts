import { test, expect, mockState } from "../support";
import { NCA_TOKEN } from "../fixtures/personas.mjs";
import { TOKEN_PAGE_PREFIXES } from "../../src/lib/tokenPages";

// REG-06: emailed links must work for recipients who have no account.
for (const prefix of TOKEN_PAGE_PREFIXES) {
  test(`signed-out visitor can open ${prefix}<token> (not sent to login, noindex)`, async ({ page, blockedRequests: _blocked }) => {
    const res = await page.goto(`${prefix}0f3a9c2e5b7d`);
    expect(res?.headers()["x-robots-tag"]).toBe("noindex, nofollow");
    await expect(page).not.toHaveURL(/\/login/);
    await expect(page.locator("body")).not.toContainText("Application error");
  });
}

test("signed-out recipient opens a real non-circumvention link and it is marked viewed", async ({ page, request, blockedRequests: _blocked }) => {
  await page.goto(`/non-circumvention/${NCA_TOKEN}`);
  await expect(page).toHaveURL(new RegExp(`/non-circumvention/${NCA_TOKEN}$`));
  await expect(page.getByText("Agreement Not Found")).toHaveCount(0);
  await expect.poll(async () => (await mockState<{ status: string }>(request, "non_circumvention_agreements"))[0].status).toBe("viewed");
});

test("an invalid non-circumvention link shows not found instead of a login prompt", async ({ page, blockedRequests: _blocked }) => {
  await page.goto("/non-circumvention/not-a-real-token");
  await expect(page.getByRole("heading", { name: "Agreement Not Found" })).toBeVisible();
  await expect(page).not.toHaveURL(/\/login/);
});
