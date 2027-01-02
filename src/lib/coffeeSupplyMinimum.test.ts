import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { COFFEE_ACK_LABELS, COFFEE_SUPPLY_MINIMUM, coffeeAckLabelsFor, isCurrentCoffeeSupplyTemplate, unissuedCoffeeTermsNeedRefresh } from "./agreements/coffeeSupplyPackage";

const from = vi.hoisted(() => vi.fn());
vi.mock("./supabaseAdmin", () => ({ supabaseAdmin: { from } }));
import { getSignedCoffeeAgreement, getEffectiveCoffeeAgreement, requireExecutedCoffeeSupplyAgreement, isCoffeeAgreementClosedForSigning } from "./placementAgreements";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const read = (rel: string) => readFileSync(ROOT + rel, "utf8");
const current = { version: 5, content_html: "<p>Five Hundred Dollars ($500.00) per brewer per month</p>" };
const legacy = { version: 3, content_html: "<p>One Thousand Dollars ($1,000.00) per machine per month</p>" };

describe("coffee supply minimum for new agreements", () => {
  it("v5 migration uses $500 per brewer per month and preserves history", () => {
    const sql = read("supabase/migrations/20270102100300_coffee_supply_agreement_v5.sql");
    expect(sql).toContain("Five Hundred Dollars ($500.00) per brewer per month");
    expect(sql).toContain("minimum purchase requirement of $500 per brewer per month");
    expect(sql).toContain("content_html = expected_html");
    expect(sql).not.toContain("UPDATE public.user_agreements");
  });
  it("only the approved version and content qualifies for current signing", () => {
    expect(isCurrentCoffeeSupplyTemplate(current)).toBe(true);
    expect(isCurrentCoffeeSupplyTemplate(legacy)).toBe(false);
    expect(isCurrentCoffeeSupplyTemplate({ ...current, content_html: legacy.content_html })).toBe(false);
    expect(isCurrentCoffeeSupplyTemplate(null)).toBe(false);
  });
  it("current acknowledgments match the new price without rewriting historical acknowledgments", () => {
    expect(COFFEE_SUPPLY_MINIMUM).toBe("$500 per brewer per month");
    expect(coffeeAckLabelsFor(current)).toEqual(COFFEE_ACK_LABELS);
    const min = coffeeAckLabelsFor(legacy).find((a) => a.key === "coffee_ack_minimum_purchase");
    expect(min?.label).not.toContain("$500");
    expect(min?.label).toContain("displayed agreement");
  });
  it("advertisement and standalone agreement share current commercial term", () => {
    const form = read("src/app/smart-coolers/[id]/checkout/CheckoutForm.tsx");
    expect(form).toContain("COFFEE_SUPPLY_MINIMUM");
    expect(form).not.toContain("$360 per brewer");
    expect(read("src/app/coffee/agreement/page.tsx")).toContain("COFFEE_SUPPLY_MINIMUM");
    expect(read("src/app/api/coffee/agreement/sign/route.ts")).toContain("body.template_version !== active.version");
    expect(read("src/app/api/smart-coolers/machines/[id]/checkout/route.ts")).toContain("fol_template_version !== template.version");
  });
});

describe("unissued combined coffee drafts", () => {
  const draft = { agreement_status: "draft", coffee_supply_required: true, coffee_supply_snapshot: legacy };
  it("requires an old or missing snapshot to be refreshed for first issuance", () => {
    expect(unissuedCoffeeTermsNeedRefresh(draft)).toBe(true);
    expect(unissuedCoffeeTermsNeedRefresh({ ...draft, agreement_status: "generated" })).toBe(true);
    expect(unissuedCoffeeTermsNeedRefresh({ ...draft, coffee_supply_snapshot: null })).toBe(true);
    expect(unissuedCoffeeTermsNeedRefresh({ ...draft, coffee_supply_snapshot: current })).toBe(false);
    expect(unissuedCoffeeTermsNeedRefresh({ ...draft, coffee_supply_required: false })).toBe(false);
  });
  it("does not change terms of prior issued or signed agreements", () => {
    for (const status of ["sent", "viewed", "signed", "countersigned", "executed"]) {
      expect(unissuedCoffeeTermsNeedRefresh({ ...draft, agreement_status: status })).toBe(false);
    }
    expect(unissuedCoffeeTermsNeedRefresh({ ...draft, sent_at: "2026-12-01" })).toBe(false);
    expect(unissuedCoffeeTermsNeedRefresh({ ...draft, operator_signed_at: "2026-12-01" })).toBe(false);
  });
  it("first-issuance guard runs before email or signature RPC", () => {
    const send = read("src/app/api/sales/agreements/[id]/send/route.ts");
    const sign = read("src/app/api/agreements/sign/[token]/sign/route.ts");
    expect(send.indexOf("if (unissuedCoffeeTermsNeedRefresh(agreement))")).toBeGreaterThan(0);
    expect(send.indexOf("if (unissuedCoffeeTermsNeedRefresh(agreement))")).toBeLessThan(send.indexOf("getResend().emails.send"));
    expect(sign.indexOf("if (unissuedCoffeeTermsNeedRefresh(agreement))")).toBeGreaterThan(0);
    expect(sign.indexOf("if (unissuedCoffeeTermsNeedRefresh(agreement))")).toBeLessThan(sign.indexOf("supabaseAdmin.rpc"));
  });
});

describe("existing signed coffee agreements", () => {
  it("loads the original template when the latest agreement is signed, without creating a new row", async () => {
    const historical = { status: "fully_executed", agreement_template_id: "original" };
    const oldTemplate = { id: "original", ...legacy };
    const query = { select: vi.fn(), eq: vi.fn(), not: vi.fn(), order: vi.fn(), limit: vi.fn(), maybeSingle: vi.fn(), single: vi.fn() };
    for (const fn of [query.select, query.eq, query.not, query.order, query.limit]) fn.mockReturnValue(query);
    query.maybeSingle.mockResolvedValue({ data: historical });
    query.single.mockResolvedValue({ data: oldTemplate });
    from.mockReturnValue(query);
    expect(await getSignedCoffeeAgreement("synthetic-owner")).toEqual({ agreement: historical, template: oldTemplate });
    expect(query.eq).toHaveBeenCalledWith("user_id", "synthetic-owner");
    expect(query.eq).toHaveBeenCalledWith("id", "original");
  });

  it("does not bypass a later correction or decline by discovering an older signed row", async () => {
    const query = { select: vi.fn(), eq: vi.fn(), not: vi.fn(), order: vi.fn(), limit: vi.fn(), maybeSingle: vi.fn() };
    for (const fn of [query.select, query.eq, query.not, query.order, query.limit]) fn.mockReturnValue(query);
    query.maybeSingle.mockResolvedValue({ data: { status: "correction_requested" } });
    from.mockClear();
    from.mockReturnValue(query);
    expect(await getSignedCoffeeAgreement("synthetic-owner")).toBeNull();
    expect(from).toHaveBeenCalledTimes(1);
  });
});

describe("historical coffee agreement continuity with a newer neutral draft", () => {
  type Row = { id: string; user_id: string; agreement_type: string; agreement_template_id: string; status: string; created_at: string };
  const row = (id: string, status: string, created_at: string): Row => ({
    id, status, created_at, user_id: "synthetic-owner", agreement_type: "coffee_supply", agreement_template_id: id + "-template",
  });
  const originalTemplate = { id: "historical-template", agreement_type: "coffee_supply", ...legacy };
  function syntheticDatabase(rows: Row[]) {
    from.mockReset();
    from.mockImplementation((table: string) => {
      let selected: Record<string, unknown>[] = table === "user_agreements" ? [...rows] : [originalTemplate];
      const q = {
        select: vi.fn(() => q),
        eq: vi.fn((column: string, value: string) => { selected = selected.filter(r => r[column] === value); return q; }),
        not: vi.fn((column: string, operator: string, values: string) => {
          expect(operator).toBe("in");
          selected = selected.filter(r => !values.slice(1, -1).split(",").includes(String(r[column])));
          return q;
        }),
        order: vi.fn(() => { selected.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))); return q; }),
        limit: vi.fn((limit: number) => { selected = selected.slice(0, limit); return q; }),
        maybeSingle: vi.fn(async () => ({ data: selected[0] ?? null })),
        single: vi.fn(async () => ({ data: selected[0] ?? null })),
      };
      return q;
    });
  }

  it.each(["not_started", "draft"])("a newer %s does not mask signed history, PDF access or commerce eligibility", async status => {
    const historical = row("historical", "fully_executed", "2026-12-01");
    syntheticDatabase([row("newer", status, "2027-01-01"), historical,
      { ...row("other", "fully_executed", "2027-01-02"), user_id: "another-user" }]);
    expect(await getSignedCoffeeAgreement("synthetic-owner")).toEqual({ agreement: historical, template: originalTemplate });
    expect(await getEffectiveCoffeeAgreement("synthetic-owner")).toEqual(historical);
    expect(await requireExecutedCoffeeSupplyAgreement("synthetic-owner")).toBeNull();
    expect(read("src/app/api/coffee/agreement/pdf/route.ts")).toContain("getEffectiveCoffeeAgreement(userId)");
  });

  it("a newer draft also preserves a pending countersignature without granting checkout", async () => {
    const historical = row("historical", "provider_signed_pending_company_countersign", "2026-12-01");
    syntheticDatabase([historical, row("newer", "not_started", "2027-01-01")]);
    expect(await getSignedCoffeeAgreement("synthetic-owner")).toEqual({ agreement: historical, template: originalTemplate });
    expect(await requireExecutedCoffeeSupplyAgreement("synthetic-owner")).toContain("awaiting Apex AI countersignature");
  });

  it.each(["correction_requested", "declined", "revoked", "superseded"])("a later %s remains authoritative even with a subsequent draft", async status => {
    const disposition = row("disposition", status, "2026-12-20");
    syntheticDatabase([row("historical", "fully_executed", "2026-12-01"), disposition, row("newer", "draft", "2027-01-01")]);
    expect(await getEffectiveCoffeeAgreement("synthetic-owner")).toEqual(disposition);
    expect(await getSignedCoffeeAgreement("synthetic-owner")).toBeNull();
    expect(await requireExecutedCoffeeSupplyAgreement("synthetic-owner")).not.toBeNull();
    expect(isCoffeeAgreementClosedForSigning(await getEffectiveCoffeeAgreement("synthetic-owner"))).toBe(["declined", "revoked"].includes(status));
  });

  it("the versioned GET and POST respect a closed staff disposition before initialization", () => {
    for (const path of ["src/app/api/coffee/agreement/route.ts", "src/app/api/coffee/agreement/sign/route.ts"]) {
      const source = read(path);
      expect(source.indexOf("if (isCoffeeAgreementClosedForSigning(")).toBeGreaterThan(0);
      expect(source.indexOf("if (isCoffeeAgreementClosedForSigning(")).toBeLessThan(source.indexOf("await getOrStartAgreement("));
    }
  });
  it("a first-time customer with only a draft still needs to sign", async () => {
    syntheticDatabase([row("newer", "draft", "2027-01-01")]);
    expect(await getSignedCoffeeAgreement("synthetic-owner")).toBeNull();
    expect(await requireExecutedCoffeeSupplyAgreement("synthetic-owner")).toContain("Sign the Equipment");
  });
});
