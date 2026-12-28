import type { Page } from "@playwright/test";
import { test, expect, signIn, tokenFor, mockState } from "../support";

// S4-01: the lead follow-up queue. Synthetic leads only; nothing is sent to anyone.
type Lead = { id: string; business_name: string; next_followup_at?: string | null; last_contacted_at?: string | null };
const OVERDUE = "10000000-0000-4000-8000-000000000002";
const NEW_LEAD = "10000000-0000-4000-8000-000000000001";

const queue = (page: Page) => page.locator("#follow-ups");
const dueList = (page: Page) => queue(page).getByRole("list", { name: "Follow-ups due" });
const editWindow = (page: Page) => page.locator("div.fixed.inset-0").filter({ has: page.getByRole("heading", { name: "Edit Lead" }) });
const localMidnight = (page: Page, y: number, m: number, d: number) =>
  page.evaluate(([yy, mm, dd]) => new Date(yy, mm - 1, dd).toISOString(), [y, m, d]);

test("a rep's queue shows only their own overdue and never-contacted leads", async ({ page, blockedRequests: _blocked }) => {
  await signIn(page, "salesRep", "/sales/leads");
  await expect(queue(page)).toContainText("1 overdue · 0 due today · 1 not yet contacted");
  await expect(dueList(page).getByRole("button", { name: "Synthetic Overdue Prospect" })).toBeVisible();
  await expect(dueList(page)).toContainText("Overdue · ");
  for (const hidden of ["Synthetic Team Prospect", "Synthetic Lost Prospect", "Synthetic Later Prospect"]) {
    await expect(dueList(page)).not.toContainText(hidden);
  }

  await queue(page).getByRole("button", { name: /^Not yet contacted/ }).click();
  const fresh = queue(page).getByRole("list", { name: "Leads not yet contacted" });
  await expect(fresh.getByRole("button", { name: "Synthetic Prospect", exact: true })).toBeVisible();
});

test("logging a contact with a later date takes the lead out of the queue", async ({ page, request, blockedRequests: _blocked }) => {
  await signIn(page, "salesRep", "/sales/leads");
  const row = dueList(page).getByRole("listitem").filter({ hasText: "Synthetic Overdue Prospect" });
  await row.getByLabel("Next follow-up").fill("2099-02-01");
  await row.getByRole("button", { name: "Log contact" }).click();
  await expect(queue(page)).toContainText("Nothing due.");
  await expect(queue(page)).toContainText("0 overdue · 0 due today");

  const lead = (await mockState<Lead>(request, "sales_leads")).find((l) => l.id === OVERDUE);
  expect(lead?.next_followup_at).toBe(await localMidnight(page, 2099, 2, 1));
  expect(Date.now() - Date.parse(lead?.last_contacted_at ?? "")).toBeLessThan(5 * 60_000);
});

test("a follow-up set for today from the lead window is due today", async ({ page, request, blockedRequests: _blocked }) => {
  await signIn(page, "salesRep", "/sales/leads");
  await queue(page).getByRole("button", { name: /^Not yet contacted/ }).click();
  await queue(page).getByRole("button", { name: "Synthetic Prospect", exact: true }).click();

  const today = await page.evaluate(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  });
  await editWindow(page).getByLabel("Next follow-up").fill(today);
  await editWindow(page).getByRole("button", { name: "Save date" }).click();
  await editWindow(page).getByRole("button", { name: "Cancel" }).click();

  await queue(page).getByRole("button", { name: /^Due/ }).click();
  const row = dueList(page).getByRole("listitem").filter({ hasText: "Synthetic Prospect" }).filter({ hasNotText: "Overdue Prospect" });
  await expect(row).toContainText("Due today");
  await expect(queue(page)).toContainText("1 overdue · 1 due today · 0 not yet contacted");
  const lead = (await mockState<Lead>(request, "sales_leads")).find((l) => l.id === NEW_LEAD);
  expect(lead?.last_contacted_at ?? null).toBeNull();
});

test("the sales dashboard counts follow-ups and links to the queue", async ({ page, blockedRequests: _blocked }) => {
  await signIn(page, "salesRep", "/sales");
  const summary = page.getByRole("region", { name: "Lead follow-ups" });
  await expect(summary.getByRole("definition").first()).toHaveText("1");
  await expect(summary).toContainText("Not yet contacted");
  await summary.getByRole("link", { name: "Open follow-ups" }).click();
  await expect(page).toHaveURL(/\/sales\/leads#follow-ups$/);
  await expect(dueList(page)).toContainText("Synthetic Overdue Prospect");
});

test("leadership sees the whole team's follow-ups; the API scopes a rep to their own", async ({ page, request, blockedRequests: _blocked }) => {
  await signIn(page, "salesLeader", "/sales/leads");
  await expect(dueList(page)).toContainText("Synthetic Team Prospect");
  await expect(dueList(page)).toContainText("Synthetic Overdue Prospect");
  await expect(dueList(page)).not.toContainText("Synthetic Lost Prospect");

  const res = await request.get("/api/sales/leads/follow-ups", {
    headers: { Authorization: `Bearer ${await tokenFor(request, "salesRep")}` },
  });
  expect(res.status()).toBe(200);
  const body = (await res.json()) as { due: Lead[]; notContacted: Lead[] };
  expect([...body.due, ...body.notContacted].map((l) => l.business_name).sort())
    .toEqual(["Synthetic Overdue Prospect", "Synthetic Prospect"]);

  const anon = await request.get("/api/sales/leads/follow-ups");
  expect(anon.status()).toBe(403);
});
