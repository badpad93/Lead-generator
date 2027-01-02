import { describe, it, expect } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

/**
 * Existing customer payment paths are isolated from Vinnie. Two proofs:
 *  1. Structural: no existing QuickBooks payment file imports anything
 *     under src/lib/commerce or src/lib/assistant, and the Vinnie adapter
 *     is imported only by its allowlisted callers.
 *  2. Byte equality with the pre-Phase-2 baseline commit (the last main
 *     commit before any Vinnie work, 78ebc7e) for every existing payment
 *     file, when that commit is available locally (full clones and review
 *     environments; shallow CI checkouts run the structural proofs only).
 *     A fixed baseline is used deliberately: main itself briefly carried
 *     the pre-correction Phase 2 changes, so "equal to main" is not the
 *     property that matters; "equal to what customers were paying through
 *     before Phase 2" is.
 *     One deliberate exception: the OAuth callback route was hardened after
 *     the baseline (realm id validation, CodeQL SSRF finding). It is pinned
 *     to the exact hardened blob instead, so any further change to it still
 *     fails this proof until reviewed here.
 */
const ROOT = process.cwd();
export const PRE_PHASE2_BASELINE = "78ebc7e7657a675d5f4fcf2de80b9a01cc7b1ede";
export const EXISTING_PAYMENT_FILES = [
  "src/lib/quickbooks.ts",
  "src/lib/coffeeInvoiceRetry.ts",
  "src/lib/leadGeneratorSubscription.ts",
  "src/app/api/quickbooks/oauth/route.ts",
  "src/app/api/quickbooks/oauth/callback/route.ts",
  "src/app/api/webhooks/quickbooks/route.ts",
  "src/app/api/coffee/checkout/route.ts",
  "src/app/api/coffee/guest-checkout/route.ts",
  "src/app/api/coffee/orders/[id]/invoice/route.ts",
  "src/app/api/machine-listings/[id]/checkout/route.ts",
  "src/app/api/user-listings/[id]/checkout/route.ts",
  "src/app/api/agreements/token/[token]/checkout/route.ts",
  "src/app/api/account/workflows/[id]/pay-balance/route.ts",
  "src/app/api/checkout/route.ts",
  "src/app/api/admin/storefronts/payouts/release/route.ts",
  "src/app/api/sales/orders/[id]/send/route.ts",
  "src/lib/storefront/quickbooksStorefront.ts",
  "src/app/api/smart-coolers/machines/[id]/checkout/route.ts",
  "src/lib/locationServicesBilling.ts",
];
/** Files changed on purpose after the baseline: git blob id of the reviewed content. */
export const HARDENED_AFTER_BASELINE: Record<string, string> = {
  // Phase 0A SEC-12 + SEC-15 (reviewed): record-ownership check before any
  // work, and the order/quote HTML stored in the private sales-documents
  // bucket (path persisted, signed on read). Invoice creation and payment
  // ledger calls are unchanged. OPS-01: Resend client built with the
  // monitored createResend() factory (alerts on failed sends; same behaviour).
  "src/app/api/sales/orders/[id]/send/route.ts": "9758a32d6b225f59d349f9b7d5b2c9530fbf343a",
  // Phase 0A SEC-04: state bound to the admin session (httpOnly cookie),
  // admin session required on callback, no silent company replacement.
  "src/app/api/quickbooks/oauth/callback/route.ts": "83d7f21262714ace0fc29733a0767a76f581beec",
  "src/app/api/quickbooks/oauth/route.ts": "3b39ea5c0f2c4af2acd1a746d2bac1ec840a5a2a",
  // Direct smart-cooler checkout: coffee v5 adds a read-only contract/version
  // gate before any purchase or provider call. Mock route tests prove stale
  // and unavailable terms make zero writes/invoices; current and machine-only
  // checkout retain the existing invoice line amounts.
  "src/app/api/smart-coolers/machines/[id]/checkout/route.ts": "4167504b0d993c026ddf71145eef019747ca610d",
  // New post-baseline payment lib: location-services weekly billing (QuickBooks invoices).
  "src/lib/locationServicesBilling.ts": "4eaa3ce230f14130056f259e9157b5bb9d46a498",
  // Phase 0A SEC-13: QuickBooks webhook HMAC compared in constant time
  // (safeEqual from @/lib/safeCompare); no other change to the module.
  "src/lib/quickbooks.ts": "ea0a46bfdae207e209bf99bbee24f7b661384cf5",
  // Phase 0A TXN-02: smart-cooler purchases marked paid from the verified
  // QuickBooks payment webhook (settled invoice only, conditional write).
  "src/app/api/webhooks/quickbooks/route.ts": "416e9952ebf5b4f32ebef12e43bf2a4e6bf53e48",
  // Stripe removal — customer payment routes collapsed to QuickBooks-only
  // (Stripe branches and the stripe dependency removed). Pinned to the
  // reviewed post-removal content so any further drift still fails here.
  "src/app/api/coffee/checkout/route.ts": "3a759a1d81901759ee13db70c70379aa79f21b39",
  "src/app/api/coffee/guest-checkout/route.ts": "b36053061341225a189b9b74fa2211164f17508d",
  // Phase 0A OPS-01 (reviewed): Resend client now from the monitored
  // createResend() factory; checkout logic unchanged.
  "src/app/api/machine-listings/[id]/checkout/route.ts": "2310fd07f7bacd8c42343723baba655f0c9d6a36",
  "src/app/api/agreements/token/[token]/checkout/route.ts": "985e31c346257c908f9110a7160949d08f56771b",
  "src/app/api/checkout/route.ts": "b7e3c539257c804107e616d3dcedab837d340e61",
};
const ADAPTER_IMPORTERS_ALLOWED = new Set([
  "src/lib/commerce/checkout.ts",
  "src/lib/commerce/checkoutAccess.ts",
  "src/lib/commerce/catalogReadiness.ts",
  "src/app/api/admin/commerce/catalog-readiness/route.ts",
  "src/app/api/admin/commerce/qbo-items/route.ts",
  "src/app/admin/commerce/catalog/page.tsx",
]);

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(p);
  }
  return out;
}

function baselineAvailable(): boolean {
  try {
    execFileSync("git", ["cat-file", "-e", `${PRE_PHASE2_BASELINE}^{commit}`], { cwd: ROOT, stdio: "pipe" });
    return true;
  } catch {
    return false;
  }
}

describe("existing payment routes are isolated from Vinnie", () => {
  it("no existing QuickBooks payment file imports Vinnie commerce or assistant code", () => {
    for (const f of EXISTING_PAYMENT_FILES) {
      const src = readFileSync(join(ROOT, f), "utf8");
      expect(src, f).not.toMatch(/from ["']@\/lib\/commerce\//);
      expect(src, f).not.toMatch(/from ["']@\/lib\/assistant\//);
      expect(src, f).not.toMatch(/quickbooksAdapter/);
    }
  });

  it("the Vinnie adapter is imported only by its allowlisted callers, none of them customer payment routes", () => {
    const importers = walk(join(ROOT, "src"))
      .filter((p) => /quickbooksAdapter["']/.test(readFileSync(p, "utf8")))
      .map((p) => p.slice(ROOT.length + 1))
      .filter((p) => p !== "src/lib/commerce/quickbooksAdapter.ts");
    for (const p of importers) expect(ADAPTER_IMPORTERS_ALLOWED.has(p), `unexpected adapter importer: ${p}`).toBe(true);
    expect(importers.length).toBeGreaterThan(0);
  });

  it("every module that imports the shared QuickBooks client is either the Vinnie adapter or a covered existing payment path", () => {
    const importers = walk(join(ROOT, "src"))
      .filter((p) => /from ["']@\/lib\/quickbooks["']/.test(readFileSync(p, "utf8")))
      .map((p) => p.slice(ROOT.length + 1))
      .filter((p) => p !== "src/lib/commerce/quickbooksAdapter.ts");
    const covered = new Set(EXISTING_PAYMENT_FILES);
    for (const p of importers) expect(covered.has(p), `QuickBooks importer not covered by the isolation proof: ${p}`).toBe(true);
  });

  it("the shared QuickBooks module carries no Vinnie-specific code", () => {
    const src = readFileSync(join(ROOT, "src/lib/quickbooks.ts"), "utf8");
    expect(src).not.toMatch(/vinnie|commerce_quotes|ItemRef|getInvoiceWithLink|isTrustedInvoiceLink|timingSafeEqual/i);
  });

  it("every deliberately hardened payment file is byte-identical to its reviewed content", () => {
    for (const [f, blob] of Object.entries(HARDENED_AFTER_BASELINE)) {
      const actual = execFileSync("git", ["hash-object", f], { cwd: ROOT, encoding: "utf8" }).trim();
      expect(actual, `${f} changed since its hardening was reviewed; update HARDENED_AFTER_BASELINE only with that review`).toBe(blob);
    }
  });

  it("every other existing payment file is byte-identical to the pre-Phase-2 baseline", () => {
    if (!baselineAvailable()) {
      console.warn("pre-Phase-2 baseline commit is not available locally (shallow clone); byte-equality proof skipped, structural proofs above still ran.");
      return;
    }
    for (const f of EXISTING_PAYMENT_FILES.filter((p) => !(p in HARDENED_AFTER_BASELINE))) {
      const diff = execFileSync("git", ["diff", "--stat", PRE_PHASE2_BASELINE, "--", f], { cwd: ROOT, encoding: "utf8" });
      expect(diff, `${f} differs from the pre-Phase-2 baseline`).toBe("");
    }
    for (const removed of ["src/lib/quickbooksOAuthState.ts", "src/app/api/quickbooks/oauthCallback.test.ts"]) {
      expect(() => statSync(join(ROOT, removed)), `${removed} should not exist`).toThrow();
    }
  });
});
