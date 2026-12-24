import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

vi.mock("resend", () => ({ Resend: class { emails = { send: vi.fn() }; } }));

/* Phase 0A — SEC-03 follow-up: admin payout emails must not carry full bank numbers. */
describe("maskBankNumber", () => {
  it("keeps only the last four digits", async () => {
    const { maskBankNumber } = await import("./marketplaceEmail");
    expect(maskBankNumber("021000021")).toBe("••••0021");
    expect(maskBankNumber("12 3456 7890")).toBe("••••7890");
    expect(maskBankNumber(null)).toBe("");
  });

  it("the payout email template never interpolates raw routing/account numbers", () => {
    const src = readFileSync(fileURLToPath(new URL("./marketplaceEmail.ts", import.meta.url)), "utf8");
    expect(src).not.toMatch(/\$\{payoutRoutingNumber\}/);
    expect(src).not.toMatch(/\$\{payoutAccountNumber\}/);
    expect(src).toContain("${maskBankNumber(payoutRoutingNumber)}");
    expect(src).toContain("${maskBankNumber(payoutAccountNumber)}");
  });
});
